export default {
  continent: 'central_earth',

  relics: [
    {
      code: 'central_earth_clapperless_bronze_bell',
      nameVi: 'Chuông Đồng Không Lưỡi',
      loreVi: 'Chiếc chuông thuyền đúc ở lò Chu Sơn, lưỡi chuông đã thất lạc từ thuở nào. Đêm gió bấc, áp tai vào thành chuông vẫn nghe tiếng ngân trầm như cá voi gọi bầy ở phương xa, rồi tắt dần như một lời hẹn đã được giữ.'
    },
    {
      code: 'central_earth_poplar_scroll_rod',
      nameVi: 'Trục Cuộn Gỗ Hồ Dương',
      loreVi: 'Nửa trục gỗ hồ dương khô như xương, một đầu khắc hoa sen, đầu kia gãy gọn. Hai vết gãy từng khít nhau đến mức không lọt nổi một hạt cát, dù hai nửa đã nằm cách nhau cả một biển cát mênh mông.'
    },
    {
      code: 'central_earth_fossilized_peach_pit',
      nameVi: 'Hạt Đào Hóa Thạch',
      loreVi: 'Hạt đào cứng như ngọc, vân hồng chạy vòng như tuổi của cây. Đặt trong lòng bàn tay vào một sáng đầu xuân, nó ấm lên một chút, như vẫn còn nhớ rằng mình từng muốn nảy mầm.'
    },
    {
      code: 'central_earth_unburning_paper_lamp',
      nameVi: 'Đèn Giấy Không Cháy',
      loreVi: 'Ngọn đèn giấy dó dán hồ nếp, bấc đã tắt từ đời nào. Vậy mà mỗi khi có người nhắc đến kẻ đã đi xa, lớp giấy lại hửng lên một quầng vàng nhạt, chỉ đủ soi một gương mặt.'
    },
    {
      code: 'central_earth_worn_black_go_stone',
      nameVi: 'Quân Cờ Đen Mòn Dấu Tay',
      loreVi: 'Quân cờ đá huyền mòn lõm một bên, đúng chỗ hai đầu ngón tay của người từng kẹp nó suốt mấy chục mùa đông chờ đợi. Nó không còn tự đi nữa, nhưng vẫn lạnh hơn mọi viên đá khác trong túi.'
    },
    {
      code: 'central_earth_clamshell_inkstone',
      nameVi: 'Nghiên Mực Vỏ Trai',
      loreVi: 'Nghiên mực mài từ vỏ trai biển, lòng nghiên còn vương một vệt xanh lục không bao giờ khô. Chữ viết bằng thứ mực mài trên nghiên ấy, đọc lên luôn nghe thoảng tiếng sóng vỗ vào mạn thuyền.'
    }
  ],

  tales: [
    {
      code: 'central_earth_tea_waiting_for_thunder',
      titleVi: 'Ấm trà chờ sét',
      cityId: 38,
      textVi: 'Trên mái Sấm Động Trà Lâu dựng một cây sào đồng cao vút, dây xích nối xuống chiếc ấm gang đen bóng giữa sảnh. Chủ quán béo tròn, râu vểnh, cười bảo trà ở đây không đun bằng lửa mà bằng sét, mỗi lần mây đen kéo qua đầm là cả quán nín thở chờ. Hôm nay mây vần vũ mà sét mãi không đánh. Tiểu nhị run run ôm cây sào phụ, nài ngươi trèo lên mái giữ giùm.',
      choices: [
        {
          label: 'Trèo lên mái giữ sào đồng',
          hintVi: 'Sét có thể ghé thăm ngươi trước khi ghé ấm trà.',
          okVi: 'Ngươi bám ngói, giữ sào. Sét giáng xuống, luồng tê dại chạy dọc sống lưng rồi theo dây xích trôi tuột vào ấm. Nước sôi sùng sục, hương trà lẫn mùi khét của trời. Chủ quán rót cho ngươi chén đầu, kinh mạch như vừa được ai cọ rửa.',
          gains: ['qi'],
          check: { attr: 'con', level: 'normal' },
          failVi: 'Sét chưa đến, gió đã đến trước. Một cơn giật làm ngươi trượt chân, ôm sào lăn xuống đống rơm sau bếp. Cả quán cười nghiêng ngả, tiểu nhị đỏ mặt xin lỗi rối rít, còn ấm trà vẫn lạnh tanh.'
        },
        {
          label: 'Đặt cược giờ sét đánh',
          hintVi: 'Khách quen cá cược từng khắc; đoán trúng thì túi nặng, đoán sai thì nhẹ.',
          okVi: 'Ngươi ngước nhìn mây, nghe tiếng ếch dưới đầm bỗng im bặt, rồi đặt vào khắc kế tiếp. Đúng lúc ấy trời rạch một đường trắng xóa. Mấy lão khách quen trố mắt, lẩm bẩm rằng người lạ này hẳn đã độ kiếp vài lần.',
          gains: ['coin'],
          cost: 'coin'
        },
        {
          label: 'Dạy tiểu nhị đọc mây',
          hintVi: 'Không ai được gì ngay, nhưng đứa trẻ sẽ bớt sợ trời.',
          okVi: 'Ngươi chỉ cho tiểu nhị cách nhìn chân mây xám dần, cách đếm nhịp giữa chớp và tiếng ầm. Nó chăm chú như nghe giảng kinh. Lúc sét đánh thật, nó không còn ôm đầu mà reo lên đếm đúng. Chủ quán lặng lẽ ghi tên ngươi vào sổ khách được uống trà không lấy tiền.',
          gains: ['mercy', 'insight']
        }
      ]
    },
    {
      code: 'central_earth_painter_in_mogao_cave',
      titleVi: 'Người thợ vẽ trong hang Mạc Cao',
      cityId: 21,
      textVi: 'Ánh đèn dầu leo lắt trong một hang nhỏ ở Mạc Cao Cổ Quật. Một lão thợ vẽ gầy như que củi đang dặm lại vạt áo bay của tiên nữ trên vách, bên cạnh là chén son nghiền từ chu sa và lam thạch. Lão vừa tìm thấy sau lớp vữa sụt một nửa trục cuộn gỗ hồ dương, đầu gãy khắc thứ chữ phương xa lão đọc không trọn. Lão ho khan, hỏi ngươi có rảnh tay chăng.',
      choices: [
        {
          label: 'Nghiền màu đá giúp lão',
          hintVi: 'Việc chậm và mỏi tay, đổi lại được nghe chuyện cũ của vách hang.',
          okVi: 'Ngươi ngồi xếp bằng nghiền lam thạch suốt buổi, bột xanh mịn như khói. Lão kể về những đoàn lữ khách từng thắp đèn trong hang này, mỗi người góp một nét vẽ để cầu đường bình an. Khi ngươi đứng dậy, lòng tĩnh lặng như mặt cát sau gió.',
          gains: ['insight', 'rest'],
          cost: 'effort'
        },
        {
          label: 'Rập lại vết chữ trên trục gãy',
          hintVi: 'Có thể lần ra tung tích nửa cuộn tranh còn lại, nếu tay ngươi đủ khéo.',
          okVi: 'Ngươi phủ giấy mỏng, xoa than nhẹ như vuốt lông chim. Dòng chữ hiện lên: ngoài tên người thợ còn có tên một tòa thành sách xa tít bên kia biển cát. Lão thợ vẽ run tay đọc đi đọc lại, rồi gấp bản rập đặt vào tay ngươi.',
          gains: ['insight'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Than đè quá tay, chữ nhòe thành một vệt đen như vết chân chim trên tuyết. Lão thợ vẽ thở dài, bảo chữ đã ngủ trong vữa mấy trăm năm, chẳng vội được. Lão cất trục gỗ vào hộc, ánh đèn lại chỉ soi vạt áo tiên.',
          trace: 'central_earth_broken_poplar_scroll_west'
        },
        {
          label: 'Ngỏ ý mua trục gỗ đem bán',
          hintVi: 'Dân buôn đồ cổ trả giá hời, nhưng lão sẽ mất manh mối duy nhất.',
          okVi: 'Lão nhìn ngươi hồi lâu rồi gật đầu, vì thuốc ho cũng cần linh thạch. Ngươi bọc trục gỗ trong vải, đem bán cho một thương nhân ở Tây Vực Dị Bảo Thị. Túi nặng thêm, nhưng tối ấy ngươi cứ nghe văng vẳng tiếng ho trong hang.',
          gains: ['greed']
        }
      ]
    },
    {
      code: 'central_earth_widow_bell_clapper',
      titleVi: 'Lưỡi chuông của bà góa Chu Sơn',
      cityId: 29,
      textVi: 'Gió mặn lùa qua Chu Sơn Thủy Trại. Ở đầu cầu tàu, một bà lão tóc búi gọn ngồi vá lưới, cạnh chân là chiếc lưỡi chuông bằng đồng xanh rỉ, cứ đêm đêm lại ngân lên khe khẽ dù chẳng ai chạm vào. Bà bảo thân chuông, chồng bà đã để lại cho một người bạn ở tận bắc hải từ thuở bà còn trẻ, rồi ông không về nữa. Hàng xóm khuyên bà ném lưỡi chuông xuống biển cho yên.',
      choices: [
        {
          label: 'Hỏi tung tích thân chuông',
          hintVi: 'Có thể dẫn ngươi đến một hải cảng băng giá ở tận cùng phương Bắc.',
          okVi: 'Bà lão kể chậm rãi, như sợ đánh rơi từng chữ: những ngôi nhà dựng bằng xương cá voi, người bạn râu đỏ hay cười, lời hẹn hễ chuông còn ngân là người còn sống. Bà nhờ ngươi, nếu có ngày đi qua đó, hãy hỏi giùm bà một câu.',
          gains: ['mercy'],
          trace: 'central_earth_whale_song_from_north'
        },
        {
          label: 'Giúp bà vá cho xong tấm lưới',
          hintVi: 'Đôi tay ngươi sẽ chai thêm, bà lão có thêm một buổi chiều có người trò chuyện.',
          okVi: 'Ngươi học cách luồn thoi, thắt nút chân ruồi. Mặt trời lặn đỏ sau những cột buồm. Bà kể chuyện con cá đuối từng kéo thuyền chồng bà đi suốt mấy ngày, kể đến đâu cười đến đó. Ngươi rời bến lòng nhẹ hẳn, tay ám mùi muối và dầu cá.',
          gains: ['rest'],
          cost: 'effort'
        },
        {
          label: 'Khuyên bà buông lưỡi chuông',
          hintVi: 'Có thể giải thoát bà, cũng có thể cắt đứt sợi dây cuối cùng.',
          okVi: 'Ngươi nói về những người ở lại cũng cần được ngủ. Bà lão im rất lâu, rồi cầm lưỡi chuông ra mép cầu, nhưng không ném mà chỉ nhúng xuống nước cho tiếng ngân tắt hẳn. Bà bảo vậy là đủ, rồi nắm tay ngươi cảm ơn.',
          gains: ['insight'],
          check: { attr: 'com', level: 'normal' },
          failVi: 'Lời ngươi vụng về như mũi thoi trượt sợi. Bà lão ôm lưỡi chuông vào lòng, quay mặt ra biển, không nói thêm câu nào. Một người hàng xóm kéo ngươi đi, thì thầm rằng bà đã nghe câu ấy suốt mấy chục năm rồi.'
        }
      ]
    },
    {
      code: 'central_earth_buffalo_blocking_road',
      titleVi: 'Con trâu chắn đại lộ',
      cityId: 45,
      textVi: 'Ngay Đầu Thôn Cổ Thụ, một con trâu đen to như cái cối đá nằm chình ình giữa đại lộ, mắt lim dim nhai rơm. Phía sau là đoàn xe linh dược từ Bạch Thủy lên Thiên Kinh, phu xe quát tháo, ngựa hí, một đạo sĩ trẻ đã rút phù định thổi bay con vật. Cậu bé chăn trâu mếu máo, bảo con Mực chỉ nằm lì như thế khi trời sắp đổ mưa đá.',
      choices: [
        {
          label: 'Tin cậu bé, xin đoàn xe dừng',
          hintVi: 'Đoàn xe sẽ trễ hẹn và trút giận lên ngươi, nếu trời không mưa đá.',
          okVi: 'Ngươi lựa lời thuyết phục chủ đoàn kéo xe vào gốc đa. Chưa cạn một tuần trà, trời sầm xuống, mưa đá to bằng hạt sen trút rào rào xuống mặt đường trống. Chủ đoàn tái mặt nhìn mấy hòm linh dược còn nguyên vẹn, rồi chắp tay vái con trâu một vái.',
          gains: ['renown'],
          check: { attr: 'pol', level: 'normal' },
          failVi: 'Chủ đoàn gạt phắt lời ngươi, sai người khiêng con trâu sang lề. Đoàn xe đi chưa khuất thì trời đổ mưa đá. Ngươi nép dưới mái hiên nhà ai, nghe xa xa tiếng hòm vỡ và tiếng chửi, còn con Mực thản nhiên nhai rơm.'
        },
        {
          label: 'Tự tay đẩy trâu sang lề',
          hintVi: 'Một phen đọ gân cốt giữa đường, ai thắng thì chưa biết.',
          okVi: 'Ngươi tì vai vào mông trâu, vận khí đẩy. Con Mực quay lại nhìn ngươi bằng ánh mắt thương hại, rồi tự đứng dậy bước sang lề đúng lúc ngươi dồn hết sức, khiến ngươi ngã chúi vào bùn. Đoàn xe đi qua trong tiếng cười, nhưng khí huyết ngươi lại thông suốt lạ thường.',
          gains: ['qi'],
          cost: 'effort'
        },
        {
          label: 'Mua bó cỏ non dụ trâu',
          hintVi: 'Tốn chút linh thạch, con trâu có thể chịu dời gót, cậu bé đỡ bị mắng.',
          okVi: 'Bó cỏ còn đẫm sương vừa giơ ra, con Mực đã lồm cồm đứng dậy theo ngươi vào bãi. Cậu bé lau nước mắt, kể rằng mẹ nó dặn trâu biết trời hơn người. Đoàn xe đi khỏi, ngươi vẫn thấy cậu bé ngước nhìn mây với vẻ lo âu.',
          gains: ['mercy'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'central_earth_name_seller_ghost_market',
      titleVi: 'Kẻ bán tên ở Cô Hồn Cổ Thị',
      cityId: 39,
      textVi: 'Bụi đỏ từ Tu La Chiến Trường thổi rát mặt qua Cô Hồn Cổ Thị. Một gã mặt sẹo bày trên tấm chiếu những thẻ tre khắc tên người, rao rằng ai mua sẽ được vong binh sĩ ấy phù hộ. Một thiếu phụ áo vải đang lật từng thẻ, tìm tên chồng. Lính tuần Sát Mạch Pháo Đài đứng gần đó, mắt lườm gã như chực bắt, nhưng chưa có cớ.',
      choices: [
        {
          label: 'Mua hết thẻ đem chôn tử tế',
          hintVi: 'Hao linh thạch, có thể bị cười là kẻ khờ, nhưng những cái tên được yên.',
          okVi: 'Ngươi trả gọn cả chiếu thẻ. Gã mặt sẹo nhếch mép bỏ đi. Chiều đó ngươi đào một hố dưới gốc liễu khô sau chợ, xếp thẻ ngay ngắn, rót một chén rượu. Thiếu phụ đứng xem từ xa, rồi lặng lẽ đến cùng ngươi lấp đất.',
          gains: ['mercy'],
          cost: 'coin'
        },
        {
          label: 'Vạch mặt gã trước lính tuần',
          hintVi: 'Gã có thể có đồng bọn; công đạo đôi khi phải trả bằng một trận xô xát.',
          okVi: 'Ngươi giơ một thẻ lên, hỏi gã khắc tên người chết bằng dao cũ hay dao mới, vì vết khắc còn trắng phau. Gã vung gậy, ngươi gạt phăng và quật gã xuống cát. Lính tuần ập đến, lục ra cả bó thẻ trắng giấu dưới chiếu. Tiếng vỗ tay rộ khắp chợ.',
          gains: ['renown'],
          check: { attr: 'war', level: 'normal' },
          failVi: 'Gã nhanh hơn ngươi tưởng; một cú huých vai khiến ngươi lảo đảo, gã cuốn chiếu chạy biến vào ngõ hẹp. Lính tuần đuổi không kịp, quay lại nhìn ngươi như nhìn kẻ phá đám. Thiếu phụ vẫn đứng đó, tay không.'
        },
        {
          label: 'Giúp thiếu phụ dò sổ pháo đài',
          hintVi: 'Mất công tra sổ cả buổi, có thể chỉ tìm thấy tin buồn.',
          okVi: 'Ngươi cùng nàng ngồi lật những cuốn sổ quân ám mùi dầu đèn. Tên chồng nàng không nằm ở cột tử trận mà ở cột thương binh, đã được cho về quê dưỡng bệnh từ mùa trước. Nàng bật cười giữa nước mắt: có lẽ chàng đang đi tìm nàng ở hướng ngược lại.',
          gains: ['insight', 'mercy'],
          cost: 'effort'
        }
      ]
    },
    {
      code: 'central_earth_puppet_without_puppeteer',
      titleVi: 'Con rối không người giật',
      textVi: 'Tối nay ở {place} có gánh rối bóng dựng màn vải trắng, đèn dầu hắt bóng những nhân vật da trâu chạm thủng. Đến đoạn tướng quân từ biệt mẹ già, ngươi chợt thấy ở góc màn một bóng tiểu đồng cúi đầu tưới hoa, dù sau màn chỉ có hai nghệ nhân và tay ai cũng đang bận. Không ai trong đám đông để ý, chỉ có con mèo mướp dựng ngược lông.',
      choices: [
        {
          label: 'Lẻn ra sau màn xem cho rõ',
          hintVi: 'Có thể bắt gặp điều không nên thấy, hoặc chỉ là một trò ảo thuật.',
          okVi: 'Sau màn chỉ có hai nghệ nhân mồ hôi nhễ nhại và bộ khung tre già căng màn. Ngươi chạm vào khung, thấy nó ấm như da người. Lão trưởng gánh cười hiền, bảo khung đẽo từ rặng trúc sau một ngôi miếu cổ, nghe tuồng lâu năm nên có linh tính, thỉnh thoảng lại tự thêm một vai cho vui.',
          gains: ['insight'],
          check: { attr: 'wil', level: 'normal' },
          failVi: 'Vừa vén màn, ngọn đèn phụt tắt, bóng tối trùm lên như nước lạnh. Ngươi va vào giá gỗ, rối rơi lả tả. Khi đèn thắp lại, nghệ nhân lườm ngươi, khán giả la ó, còn cái bóng tiểu đồng đã biến mất như chưa từng có.'
        },
        {
          label: 'Ngồi xem trọn vở diễn',
          hintVi: 'Để cái bóng làm xong việc của nó; ngươi chỉ là người xem.',
          okVi: 'Ngươi ngồi yên đến hết. Lúc tướng quân trở về, bóng tiểu đồng đặt chậu hoa đã nở trước cửa nhà mẹ già, cúi chào khán giả rồi nhạt dần. Không ai vỗ tay cho nó, trừ ngươi và con mèo mướp. Sau màn, lão nghệ nhân khẽ gõ lên khung tre như vỗ vai một người bạn cũ.',
          gains: ['rest']
        },
        {
          label: 'Thưởng gánh hát thật hậu',
          hintVi: 'Có thể giúp gánh hát qua mùa đói, có thể chỉ khiến người ta xì xào về ngươi.',
          okVi: 'Ngươi đặt túi linh thạch vào khay. Trưởng gánh đứng lên giới thiệu ngươi với cả đám đông như ân nhân, khiến mặt ngươi nóng ran. Đêm ấy người ta nhắc mãi đến vị khách lạ hào phóng, chẳng ai còn nhớ đến cái bóng tiểu đồng.',
          gains: ['renown'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'central_earth_missing_character_on_stele',
      titleVi: 'Một chữ khuyết trên bia cổ',
      textVi: 'Hai thư sinh đứng cãi nhau đỏ mặt trước tấm bia đá rêu phong ở {place}. Bia ghi công một vị quan trị thủy từ triều nào đã quên tên, đúng một chữ ở dòng cuối bị nứt mất nửa. Người bảo là chữ "đê", kẻ cãi là chữ "đề", bên nào thắng sẽ được thầy đồ cho vào chép kinh ở thư các. Đám đông xúm lại xem như xem chọi gà.',
      choices: [
        {
          label: 'Rập bia, đối chiếu nét đục',
          hintVi: 'Cần mắt tinh và vốn cổ tự; sai thì thành trò cười cho cả bến.',
          okVi: 'Ngươi rập bia, so từng nét với những chữ còn nguyên do cùng một tay khắc. Nét móc cuối có dấu đục ngược, chẳng phải chữ nào trong hai chữ kia mà là chữ "đò": vị quan ấy không đắp đê, ông lập bến đò cho dân qua sông. Hai thư sinh ngẩn người, rồi cùng phá lên cười.',
          gains: ['insight', 'renown'],
          check: { attr: 'int', level: 'hard' },
          failVi: 'Ngươi hùng hồn tuyên bố là chữ "đê", rồi một lão bán nước chè ngồi gần đó khẽ chỉ ra nét móc ngược mà ngươi bỏ sót. Đám đông cười ồ. Hai thư sinh quên cả cãi nhau, quay sang thương hại ngươi.'
        },
        {
          label: 'Gợi ý họ cùng đi hỏi dân bến',
          hintVi: 'Không ai thắng; có khi cả hai cùng học được điều hay hơn.',
          okVi: 'Ngươi bảo chữ trên bia là của người xưa, nhưng chuyện xưa thì người đang sống vẫn còn nhớ. Hai thư sinh hậm hực theo ngươi ra bến, nghe một ông lái đò kể về vị quan năm xưa chèo đò giúp dân giữa mùa lũ. Lúc về, họ đã khoác vai nhau bàn cách viết lại bia ký.',
          gains: ['mercy']
        },
        {
          label: 'Đặt cược bên thư sinh áo lam',
          hintVi: 'Có kẻ nhận cược; chọn trúng thì có lời, nhưng ván này là học vấn của người khác.',
          okVi: 'Ngươi đặt cược, rồi chen vào mớm cho thư sinh áo lam vài điển cố. Cậu ta thắng, ngươi ôm tiền cược, nhưng thư sinh kia cúi đầu thu dọn bút nghiên, đôi vai gầy run run trong gió. Thầy đồ nhìn ngươi một cái, không nói gì.',
          gains: ['greed'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'central_earth_blind_doctor_mixed_medicine',
      titleVi: 'Lão lang mù và mẻ thuốc trộn',
      textVi: 'Mùi đắng ngai ngái tràn khỏi một tiệm thuốc nhỏ ở {place}. Lão lang mù đôi mắt trắng đục đang ngửi từng nắm dược thảo, chau mày bảo mẻ hàng này bị trộn. Đứa cháu gái mới học việc mặt cắt không còn giọt máu, vì chính nó cân hàng. Sáng mai đã phải sắc thuốc cho cả xóm đang lên cơn sốt rét.',
      choices: [
        {
          label: 'Nếm từng vị tìm thứ lạ',
          hintVi: 'Nếm phải thứ dữ thì khổ một phen; tìm ra thì cứu được cả xóm.',
          okVi: 'Ngươi nhai từng nhúm, nhổ ra, súc miệng bằng nước gừng. Đến nhúm thứ chín, đầu lưỡi tê rần: một thứ rễ dại giống hệt rễ thuốc, chỉ khác vân gỗ xoắn ngược. Lão lang gật gù, cô bé ngồi nhặt suốt chiều, mẻ thuốc kịp sắc trước canh gà.',
          gains: ['insight', 'mercy'],
          check: { attr: 'con', level: 'hard' },
          failVi: 'Mới đến nhúm thứ năm, lưỡi ngươi đã tê dại, đầu óc quay cuồng. Lão lang phải cạy miệng ngươi đổ nước cam thảo, cô bé chạy đi gọi hàng xóm. Đến khi ngươi tỉnh lại, trời đã chiều tối mà mẻ thuốc vẫn chưa nhặt xong.'
        },
        {
          label: 'Nhận lỗi thay cô bé',
          hintVi: 'Bảo rằng ngươi lỡ chân đá đổ thúng; lão sẽ mắng ngươi chứ không mắng nó.',
          okVi: 'Lão lang khịt mũi: "Mắt ta mù chứ mũi không mù, người lạ ạ." Nhưng rồi lão dúi cho ngươi một bó Dược Thảo Bạch Thủy phơi khô thơm nức, bảo kẻ biết che cho trẻ nhỏ thì nên giữ thuốc tốt bên mình. Cô bé nhìn ngươi, mắt đỏ hoe.',
          gains: ['mercy', 'goods'],
          itemId: 5
        },
        {
          label: 'Dạy cô bé nhận mặt thuốc',
          hintVi: 'Mất trọn buổi chiều, nhưng lần sau nó sẽ không nhầm nữa.',
          okVi: 'Ngươi bày từng vị ra mâm, chỉ cho cô bé cách bẻ rễ nghe tiếng giòn, cách soi vân dưới nắng, cách ngửi phân biệt hăng và ngọt. Nó học nhanh như chim sẻ mổ thóc. Chiều muộn, chính tay nó nhặt ra thứ rễ lạ, mặt hớn hở như vừa thắng trận.',
          gains: ['insight'],
          cost: 'effort'
        }
      ]
    },
    {
      code: 'central_earth_escaped_spirit_horse',
      titleVi: 'Con ngựa linh sổng chuồng',
      textVi: 'Tiếng vó dồn như trống trận cắt ngang phiên chợ ở {place}. Một con ngựa linh lông xám bạc, bờm bốc khói xanh, giật đứt dây cương lao qua các sạp hàng, hất tung thúng trứng, rổ hành. Chủ ngựa là một quân sĩ biên ải hớt hải chạy theo, gào lên rằng nó đang đau móng, ai làm nó hoảng thêm sẽ bị đá văng. Ngay khúc quanh trước mặt có một bà cụ bán bánh.',
      choices: [
        {
          label: 'Lao ra chặn đầu ngựa',
          hintVi: 'Liều thân; nhanh tay thì cứu được bà cụ và giữ được ngựa.',
          okVi: 'Ngươi phóng tới, chộp được mẩu dây cương đứt, xoay người theo đà ngựa chạy rồi ghìm mạnh. Con ngựa chồm lên, hí vang, nhưng dừng lại cách thúng bánh chỉ một sải tay. Quân sĩ chạy đến ôm cổ ngựa, cả chợ hò reo, bà cụ dúi cho ngươi một cái bánh còn nóng.',
          gains: ['renown'],
          check: { attr: 'war', level: 'hard' },
          failVi: 'Ngươi chỉ kịp kéo bà cụ ngã vào đống rơm; móng ngựa sượt qua vai làm ngươi đau điếng. Con ngựa lao ra đại lộ, mất hút trong bụi. Quân sĩ chạy ngang qua, không kịp cả nói lời cảm ơn.'
        },
        {
          label: 'Huýt sáo dỗ ngựa',
          hintVi: 'Ngựa linh nghe được lòng người; nếu ngươi hoảng, nó sẽ biết.',
          okVi: 'Ngươi đứng yên giữa đường, huýt một điệu trầm như gió qua đồng cỏ. Con ngựa chựng lại, tai vểnh, khói trên bờm nhạt dần. Nó bước từng bước khập khiễng đến dụi mõm vào tay ngươi. Quân sĩ đứng sững, bảo nó chưa từng chịu ai ngoài hắn.',
          gains: ['insight'],
          check: { attr: 'wil', level: 'normal' },
          failVi: 'Tiếng huýt của ngươi run lên đúng lúc con ngựa ngoái lại. Nó hí một tiếng chói tai rồi rẽ ngoặt sang dãy hàng vải, kéo theo cả tấm bạt. Khi quân sĩ tóm được nó, cả dãy phố đã ngổn ngang.'
        },
        {
          label: 'Kéo bà cụ vào sạp, mặc ngựa chạy',
          hintVi: 'An toàn nhất cho người, nhưng con ngựa sẽ lao ra đại lộ.',
          okVi: 'Ngươi bế thốc bà cụ vào sau sạp vải. Con ngựa phóng qua, ra tới đại lộ thì bị lính gác quăng lưới. Quân sĩ ngồi bệt bên con vật run rẩy, vuốt bờm nó mãi. Bà cụ không nói gì, chỉ gói cho ngươi cả mẹt bánh.',
          gains: ['mercy']
        }
      ]
    },
    {
      code: 'central_earth_parrot_reading_debts',
      titleVi: 'Con vẹt đọc sổ nợ',
      textVi: 'Trước một tiệm cầm đồ ở {place}, con vẹt lông xanh đỏ treo trong lồng tre cứ lanh lảnh đọc tên người kèm số linh thạch họ còn thiếu, giọng giống hệt ông chủ. Người qua đường che miệng cười, mấy kẻ có tên thì đỏ mặt rảo bước. Ông chủ đi vắng, cậu học việc mếu máo vì con vẹt vừa đọc tới tên… chính cậu.',
      choices: [
        {
          label: 'Dạy vẹt một câu thơ khác',
          hintVi: 'Có thể cứu danh dự cho nửa con phố, nếu vẹt chịu học.',
          okVi: 'Ngươi kiên nhẫn đọc đi đọc lại câu "Trăng soi bến cũ, khách chờ đò". Đến lần thứ mấy chục, vẹt nghiêng đầu nhại lại, rồi cứ thế ngâm suốt buổi. Cả phố thở phào; có người mời ngươi chén rượu, có người dúi vào tay ngươi gói lạc rang.',
          gains: ['renown'],
          check: { attr: 'com', level: 'normal' },
          failVi: 'Vẹt học được đúng nửa câu rồi ghép luôn vào sổ nợ: "Trăng soi bến cũ, lão Tư còn thiếu…". Tiếng cười vang cả dãy phố. Ngươi lẳng lặng chuồn đi trước khi ông chủ về.'
        },
        {
          label: 'Chép danh sách nợ đem bán',
          hintVi: 'Biết ai nợ ai là món hàng có người mua, nhưng chẳng sạch sẽ gì.',
          okVi: 'Ngươi ngồi quán nước bên đường, chép từng cái tên vẹt đọc. Tối đó, một gã cho vay nặng lãi trả cho ngươi một túi linh thạch để lấy danh sách. Ngươi ngủ không ngon; trong mơ, con vẹt đọc đến tên ngươi.',
          gains: ['greed']
        },
        {
          label: 'Trả nợ hộ cậu học việc',
          hintVi: 'Món nợ nhỏ thôi, nhưng vẹt vẫn sẽ đọc tên người khác.',
          okVi: 'Ngươi đặt linh thạch lên quầy. Cậu học việc gạch tên mình trong sổ, rồi cúi sát lồng thì thầm gì đó. Con vẹt im một thoáng, đọc sang tên người kế tiếp. Cậu thề sẽ trả ngươi bằng một ngày công nếu có dịp gặp lại.',
          gains: ['mercy'],
          cost: 'coin'
        }
      ]
    },
    {
      code: 'central_earth_well_answering_other_voice',
      titleVi: 'Giếng đáp bằng giọng người khác',
      textVi: 'Ở góc sân một ngôi miếu bỏ hoang tại {place}, có cái giếng đá miệng vuông, thành giếng mòn những vết dây gầu. Trẻ con trong vùng đố nhau hét xuống lòng giếng, vì tiếng vọng trả lời không bao giờ là giọng của mình. Ngươi cúi xuống, gió lạnh từ đáy phả lên mùi bùn và hương trầm cũ, có tiếng ai đó gọi đúng tên ngươi trước khi ngươi kịp mở miệng.',
      choices: [
        {
          label: 'Cất tiếng đáp lời giếng',
          hintVi: 'Có thể nghe được điều cần nghe, có thể bị lay động tâm thần.',
          okVi: 'Giọng dưới giếng là của một lão từ giữ miếu, chỉ hỏi ngươi: hương trên bàn thờ đã tắt bao lâu rồi? Ngươi đáp thật. Nó thở dài, và khí lạnh đáy giếng bỗng ấm lên, len vào đan điền ngươi như hơi thở của đất.',
          gains: ['insight', 'qi'],
          check: { attr: 'wil', level: 'hard' },
          failVi: 'Ngươi mở miệng mà không phát ra tiếng, chỉ nghe giọng chính mình vọng lên từ đáy, gọi tên một người ngươi đã quên. Choáng váng, ngươi lùi lại, ngã ngồi trên gạch rêu. Bọn trẻ đứng xa nhìn, không đứa nào dám cười.'
        },
        {
          label: 'Thắp lại nén trầm trong miếu',
          hintVi: 'Không cần đối đáp với giếng; một việc nhỏ cho kẻ từng giữ nơi này.',
          okVi: 'Ngươi phủi bụi bàn thờ, dựng lại bát hương đổ nghiêng, thắp một nén trầm. Khói lên thẳng tắp dù ngoài sân gió lộng. Từ phía giếng vọng lại một tiếng gầu khua nước, rồi im. Ngươi ngồi bậc thềm một lúc lâu, lòng dịu như được ai xoa đầu.',
          gains: ['mercy', 'rest']
        },
        {
          label: 'Thả gầu múc thử nước giếng',
          hintVi: 'Nước giếng cổ có khi là linh tuyền, có khi chỉ là nước đọng chờ người.',
          okVi: 'Dây gầu dài đến mức ngươi tưởng chẳng bao giờ chạm nước. Khi kéo lên, gầu nặng trĩu thứ nước trong vắt, lạnh buốt mà ngọt. Một ngụm trôi xuống, linh khí tản khắp tứ chi như rễ cây gặp mưa đầu mùa.',
          gains: ['qi'],
          cost: 'effort'
        }
      ]
    },
    {
      code: 'central_earth_kite_pulling_east',
      titleVi: 'Con diều cứ giằng về phía đông',
      textVi: 'Một bé gái ngồi trên bờ đê ở {place}, tay ghì cuộn dây diều đến tím cả ngón. Con diều giấy hình cá chép, vẽ phù chú bằng son đỏ, ông nội nó dán trước khi mất, giờ không hạ xuống được nữa, cứ giằng về hướng đông như có ai bên kia giữ đầu dây. Gió đã lặng mà diều vẫn căng. Nó ngước lên hỏi ngươi có nên cắt dây không.',
      choices: [
        {
          label: 'Lần theo hướng diều kéo',
          hintVi: 'Mất cả buổi lội ruộng, có thể tìm được điều ông nó để lại.',
          okVi: 'Ngươi dắt cô bé lội qua mấy thửa ruộng. Dưới gốc hòe ven sông, diều chúc đầu xuống, chỉ vào một hộp gỗ chôn nông: bên trong là bộ khung diều chưa dán giấy và mảnh giấy dặn "đợi cháu lớn thì cùng làm". Diều hạ xuống, nhẹ như một chiếc lá.',
          gains: ['mercy', 'insight'],
          cost: 'effort'
        },
        {
          label: 'Cắt dây thả diều đi',
          hintVi: 'Con bé sẽ khóc, nhưng có những thứ cần được thả.',
          okVi: 'Ngươi rút dao nhỏ, đưa cho cô bé tự cắt. Con diều cá chép vút lên, bay thẳng về phía mặt trời mọc. Cô bé khóc một hồi rồi vẫy tay, bảo ông nó vốn thích đi xa. Hai người ngồi trên đê đến khi diều chỉ còn là một chấm đỏ.',
          gains: ['rest']
        },
        {
          label: 'Truyền chân khí kéo diều xuống',
          hintVi: 'Cần chân khí ổn định; mạnh tay quá có thể xé rách lá phù.',
          okVi: 'Ngươi nắm lấy dây, truyền từng sợi chân khí mảnh như tơ. Lá phù trên diều sáng lên rồi dịu lại, như ai đó bên kia chịu buông tay. Diều đáp xuống lòng cô bé, phù chú còn nguyên, và luồng khí vừa đi ra quay về trong ngươi tinh thuần hơn trước.',
          gains: ['qi'],
          check: { attr: 'con', level: 'easy' },
          failVi: 'Chân khí của ngươi dội mạnh quá, dây diều phựt đứt. Con diều chao một vòng rồi mất hút sau rặng tre. Cô bé không khóc, chỉ ngồi im nhìn trời, khiến ngươi thấy nặng lòng hơn cả khi nghe tiếng khóc.'
        }
      ]
    },
    {
      code: 'central_earth_maze_under_stone_street',
      titleVi: 'Mê trận dưới lòng phố đá',
      textVi: 'Từ sáng tới giờ, những người đi qua khúc phố đá xanh ở {place} cứ vòng đi vòng lại, có bà bán rau đã qua cùng một cái giếng đến lần thứ chín. Dưới lớp đá lát là một mê trận cổ dựng để chống giặc, nay mấy viên đá trận nhãn bị bánh xe trâu nghiến lệch. Một tiểu trận sư mặt tái mét ôm la bàn, chẳng biết bắt đầu từ đâu.',
      choices: [
        {
          label: 'Tính lại vị trí trận nhãn',
          hintVi: 'Cần tinh thông bát quái; tính sai thì chính ngươi cũng lạc vào trận.',
          okVi: 'Ngươi mượn la bàn, đếm bước theo cung Khảm, cung Ly, đánh dấu từng viên đá lệch bằng phấn. Đặt viên cuối cùng về chỗ, cả khúc phố như thở ra một hơi dài. Bà bán rau ngơ ngác bước ra đầu ngõ, tiểu trận sư vái ngươi đến ba lần.',
          gains: ['insight'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Ngươi đặt nhầm một viên vào cung Đoài, rồi chính ngươi đi mãi vẫn quay về cái giếng ấy. Đến trưa, lão phu xe trâu thủ phạm quay lại, ngơ ngác giẫm đúng chỗ, mê trận tự tan. Tiểu trận sư nhìn ngươi, không biết nên cười hay khóc.'
        },
        {
          label: 'Buộc dây dẫn từng người ra',
          hintVi: 'Chậm và mệt, chẳng hiểu được trận, nhưng chắc chắn không ai bị bỏ lại.',
          okVi: 'Ngươi buộc một đầu dây gai vào cột đình ngoài phố, đầu kia quấn quanh cổ tay, đi vào dắt từng người theo sợi dây mà ra. Đến chiều, tay ngươi rát đỏ, nhưng không ai còn kẹt lại. Tiểu trận sư lặng lẽ ghi lại cách làm vụng mà chắc ấy vào sổ.',
          gains: ['mercy'],
          cost: 'effort'
        },
        {
          label: 'Bán lối thoát cho người lạc',
          hintVi: 'Người lạc sẵn lòng trả tiền; tiểu trận sư sẽ bị mang tiếng bất tài.',
          okVi: 'Ngươi đứng ở đầu ngõ, ai muốn ra thì trả một ít linh thạch, ngươi đọc cho số bước. Túi nặng dần. Đến tối, nha môn gọi tiểu trận sư lên hỏi tội, còn ngươi đã đi khuất từ lâu.',
          gains: ['greed']
        }
      ]
    },
    {
      code: 'central_earth_glowing_feathered_chickens',
      titleVi: 'Bầy gà lông phát sáng',
      textVi: 'Đêm qua lò đan nhà họ Lư ở {place} nổ một tiếng long trời, mái ngói bay sang tận nhà hàng xóm. Sáng ra, cả bầy gà mái quanh xóm đều mọc lông vàng óng, tối đến phát sáng như đèn lồng, còn gà trống thì gáy ra những đốm lửa nhỏ. Hàng xóm kéo đến đòi bồi thường, nhưng ngoài ngõ đã có mấy thương lái đứng chờ, hỏi mua gà với giá cao ngất.',
      choices: [
        {
          label: 'Giúp đan sư hóa giải đan khí',
          hintVi: 'Cần hiểu dược tính; giải được thì xóm yên, gà cũng khỏe.',
          okVi: 'Ngươi xem bã đan, nhận ra lão Lư đã cho thừa một vị dương hỏa. Ngươi bày cách rắc tro trấu trộn lá sen vào máng nước. Đến chiều, lông gà nhạt dần về màu nâu, chỉ còn vài sợi ánh vàng. Lão Lư ôm ngươi khóc, vì suýt nữa cả xóm đòi đuổi lão đi.',
          gains: ['insight'],
          check: { attr: 'int', level: 'normal' },
          failVi: 'Ngươi rắc nhầm vị, bầy gà hắt hơi ra khói tím, chạy tán loạn khắp ngõ. Hàng xóm càng giận, lão Lư càng cuống. Rốt cuộc gà vẫn sáng, chỉ là sáng màu tím.'
        },
        {
          label: 'Làm mối bán gà cho thương lái',
          hintVi: 'Cả xóm có thể phát tài, cũng có thể bán đi thứ chưa ai hiểu rõ.',
          okVi: 'Ngươi đứng giữa mặc cả, mỗi nhà được một khoản, ngươi được tiền công. Cả xóm hể hả, lão Lư thoát nợ bồi thường. Mấy hôm sau nghe đồn gà của thương lái thôi sáng, nhưng lúc ấy ngươi đã đi xa.',
          gains: ['coin']
        },
        {
          label: 'Ăn thử một quả trứng sáng',
          hintVi: 'Liều vì tò mò; trứng chứa đan khí hay đan độc thì chưa biết.',
          okVi: 'Trứng luộc lên lòng đỏ vàng như mật, ăn vào ấm từ cổ xuống bụng. Ngươi ợ ra một tia lửa nhỏ, cả xóm cười lăn. Nhưng đêm ấy ngồi thiền, ngươi thấy linh khí trong người cuồn cuộn như được ai thổi bễ.',
          gains: ['qi'],
          check: { attr: 'con', level: 'normal' },
          failVi: 'Quả trứng vừa xuống bụng, ngươi nấc liên hồi, mỗi tiếng nấc lại lóe sáng như đom đóm. Suốt buổi chiều, trẻ con trong xóm chạy theo ngươi đếm nấc. Linh khí thì chẳng thấy đâu.'
        }
      ]
    },
    {
      code: 'central_earth_sealed_loom',
      titleVi: 'Khung cửi bị dán niêm',
      textVi: 'Xóm dệt ở {place} bỗng tắt lặng tiếng thoi đưa. Hai sai dịch đang dán giấy niêm lên khung cửi của một nữ thợ có chồng đi phu đắp đê chưa về, bảo nàng nợ thuế tơ mấy vụ liền. Tấm Vân Cẩm dệt dở trên khung óng ánh như mây chiều, chỉ còn chừng hai gang tay là xong; tháo xuống lúc này thì linh khí trong sợi sẽ tan hết. Hàng xóm đứng nép sau cửa, không ai dám lên tiếng.',
      choices: [
        {
          label: 'Đứng ra tranh biện với sai dịch',
          hintVi: 'Có lý thì thắng, nhưng đắc tội nha môn chẳng phải chuyện nhỏ.',
          okVi: 'Ngươi dẫn lệ thuế: vải đang trên khung chưa tính là hàng, niêm phong lúc này là trái phép. Hai sai dịch nhìn nhau, lẩm bẩm rồi bóc niêm, hẹn nàng dệt xong thì nộp. Cả xóm ùa ra, tiếng thoi lại rộn ràng như chưa từng ngừng.',
          gains: ['renown', 'mercy'],
          check: { attr: 'pol', level: 'hard' },
          failVi: 'Sai dịch nghe ngươi nói xong thì cười khẩy, ghi tên ngươi vào sổ kẻ cản trở công vụ. Niêm vẫn dán, khung cửi vẫn im. Nàng cúi đầu cảm ơn ngươi, nhưng ánh mắt nàng đã thôi hy vọng.'
        },
        {
          label: 'Nộp thay một phần thuế tơ',
          hintVi: 'Tốn linh thạch; nàng có thể dệt nốt tấm vải đang dở.',
          okVi: 'Ngươi đếm linh thạch vào tay sai dịch. Niêm được gỡ. Đêm ấy nàng dệt không nghỉ, sáng ra tấm Vân Cẩm hoàn thành, mềm như sương. Nàng gói cho ngươi một cuộn Vân Cẩm Linh Ti còn thừa trên khung, bảo sợi này dệt bằng cả lòng biết ơn.',
          gains: ['goods'],
          itemId: 3,
          cost: 'coin'
        },
        {
          label: 'Mua rẻ tấm vải dở dang',
          hintVi: 'Sai dịch muốn tiền ngay; nàng sẽ mất tấm vải đẹp nhất đời mình.',
          okVi: 'Ngươi trả một giá thấp, đủ để sai dịch gỡ niêm. Nàng cắt tấm vải dở xuống, tay run như cắt tóc tang. Ngươi đem bán ở chợ lớn, lời gấp mấy lần. Nhưng mỗi khi nghe tiếng thoi, ngươi lại nhớ đôi tay ấy.',
          gains: ['greed']
        }
      ]
    },
    {
      code: 'central_earth_lantern_bearing_your_name',
      titleVi: 'Chiếc đèn lồng mang tên ngươi',
      textVi: 'Phường làm đèn ở {place} đang tất bật chuẩn bị lễ thả đèn cho những người chết đuối trên sông năm nay. Đèn giấy dó trắng treo kín mái hiên, mỗi chiếc một cái tên viết bằng son. Giữa hàng ngàn chiếc, ngươi khựng lại trước một chiếc hồ còn ướt, nét chữ nắn nót ghi đúng tên ngươi. Bà thợ già ngẩng lên, chẳng tỏ vẻ gì ngạc nhiên.',
      choices: [
        {
          label: 'Hỏi bà thợ ai đặt chiếc đèn',
          hintVi: 'Có thể nghe một câu chuyện không mấy vui về chính mình.',
          okVi: 'Bà bảo năm nào cũng có một chiếc đèn tự hiện tên khách lạ, chẳng ai biết bàn tay nào viết. Người có tên thường kéo được một mạng người khỏi dòng sông trong năm ấy. Đêm đó ngươi ngồi bến đến canh tư, và quả thật đã kịp níu một chú tiểu đồng trượt chân khỏi mạn đò.',
          gains: ['mercy', 'renown']
        },
        {
          label: 'Tự tay thả đèn xuống sông',
          hintVi: 'Cắt đứt điềm gở hay chấp nhận nó, ngươi cũng không biết.',
          okVi: 'Ngươi thắp bấc, đặt chiếc đèn lên mặt nước. Nó trôi chậm rồi dừng lại giữa dòng, xoay một vòng như chào, rồi mới chịu xuôi. Bà thợ già gật đầu, bảo vậy là sông đã nhận lời. Ngươi ngủ một giấc dài không mộng mị.',
          gains: ['rest']
        },
        {
          label: 'Mua chiếc đèn mang theo',
          hintVi: 'Giữ điềm bên mình thay vì để dòng nước quyết định; vận may sẽ phân xử.',
          okVi: 'Ngươi trả tiền, cuộn chiếc đèn cất vào hành lý. Đêm ấy, dưới ánh trăng, nét son trên giấy nhạt dần thành một dòng chữ khác: tên một người ngươi từng gặp mà quên mất. Ngươi ngồi nhớ lại rất lâu, và hiểu ra một món nợ cũ cần trả.',
          gains: ['insight'],
          cost: 'coin',
          check: { attr: 'lck', level: 'normal' },
          failVi: 'Vừa cầm chiếc đèn lên, hồ chưa khô bong ra, giấy rách toạc đúng chỗ tên ngươi. Bà thợ già thở dài, bảo thứ không thuộc về mình thì đừng níu. Ngươi về tay không, lòng cứ lấn cấn mãi.'
        }
      ]
    }
  ],

  traces: [
    {
      code: 'central_earth_broken_poplar_scroll_west',
      titleVi: 'Nửa cuộn tranh lạc về phương Tây',
      toCityId: 91,
      clueVi: 'Bản rập vết gãy trên trục gỗ hồ dương còn một dòng chữ lạ, lão thợ vẽ Đôn Hoàng chỉ đọc ra được tên một tòa thành: Kim Sa Thư Thành. Nửa còn lại của cuộn tranh, có lẽ đã theo đoàn lạc đà về miền đất ấy.',
      arriveVi: 'Kim Sa Thư Thành nằm giữa những đồi cát vàng, mái vòm thư khố lấp lánh như vảy rắn dưới nắng. Viên quản thư già đọc bản rập, lặng người, rồi lấy từ hốc tường ra nửa trục gỗ hồ dương khắc hoa sen. Ghép lại, bức tranh hiện ra trọn vẹn: lữ khách hai phương ngồi chung bếp lửa, trao nhau lụa và sách. Ông kể tổ tiên mình và người thợ vẽ Đôn Hoàng đã cắt đôi cuộn tranh làm tín vật. Ông giữ bức tranh, trao cho ngươi nửa trục gỗ làm lời cảm tạ.',
      relic: 'central_earth_poplar_scroll_rod'
    },
    {
      code: 'central_earth_whale_song_from_north',
      titleVi: 'Tiếng ngân vọng về Kình Cốt',
      toCityId: 127,
      clueVi: 'Bà góa ở Chu Sơn kể rằng chồng bà từng theo thuyền buôn lên tận Kình Cốt Hàn Cảng, nơi người ta dựng nhà bằng xương cá voi. Thân chiếc chuông thuyền, bà bảo, đã để lại cho một người bạn râu đỏ ở đó.',
      arriveVi: 'Cổng Kình Cốt Hàn Cảng dựng bằng những chiếc xương sườn cá voi trắng ngà, băng trôi va lách cách dưới chân cầu. Một ngư phủ có bộ râu đỏ nay đã bạc trắng nghe ngươi kể chuyện bà góa Chu Sơn thì lặng đi, rồi lấy từ hộp gỗ ra thân chuông đồng không lưỡi. Ông kể chồng bà đã nhảy xuống biển băng kéo ông lên, rồi không trở lại. Bao năm nay ông không dám gửi tin. Ông đặt chiếc chuông vào tay ngươi, nhờ ngươi giữ nó, để mỗi lần nó ngân là một lời xin lỗi gửi về phương Nam.',
      relic: 'central_earth_clapperless_bronze_bell'
    }
  ],

  hidden: [
    {
      code: 'central_earth_hollow_peach_tree',
      nameVi: 'Lòng Cây Đào Rỗng',
      cityId: 4,
      textVi: 'Chỉ vào lúc hoàng hôn, khi bóng gốc đào cổ nhất ở Đào Hoa Linh Viên đổ dài đến bức tường rêu, khe nứt trên thân cây mới rộng đủ cho một người nghiêng vai lách vào. Bên trong rỗng như một gian điện nhỏ, vách gỗ chi chít tên người khắc từng đôi một qua không biết bao mùa xuân. Cánh hoa không rơi xuống mà bay ngược lên, xoáy chậm về phía khoảng trời tròn trên đỉnh. Giữa bộ rễ, một hạt đào đã hóa đá nằm như chờ ai đến nhặt.',
      relic: 'central_earth_fossilized_peach_pit'
    },
    {
      code: 'central_earth_still_lantern_pool',
      nameVi: 'Vũng Đèn Lặng',
      cityId: 57,
      textVi: 'Dưới chân cầu gỗ ở Minh Hà Độ Khẩu có một vũng nước đen lặng như sơn mài, lão lái đò già chỉ dẫn khách đến khi được hỏi đúng lời. Những ngọn đèn giấy người đời thả cho kẻ đã khuất đều trôi về đây rồi dừng lại, không chìm, không cháy. Mỗi ngọn hửng lên một cảnh nhỏ: một bà mẹ thổi lửa nấu cơm, một đứa trẻ đuổi chuồn chuồn, hai ông già cãi nhau vì nước cờ. Lão bảo đó là những ký ức chưa muốn qua sông. Một ngọn đèn đã tắt bấc lặng lẽ trôi đến bên tay ngươi.',
      relic: 'central_earth_unburning_paper_lamp'
    }
  ],

  mysteries: [
    {
      code: 'central_earth_unfinished_go_game',
      titleVi: 'Ván cờ chưa tàn',
      relic: 'central_earth_worn_black_go_stone',
      stages: {
        start: {
          textVi: 'Chủ một trà lâu cũ cạnh bến sông kéo ngươi vào gian trong, giọng run run. Trên bàn cờ gỗ mun, những quân đen cứ đêm đêm tự dời đi một nước, sáng ra khách quen xúm lại bàn tán, còn quân trắng thì không ai dám động. Bàn cờ là di vật của bà nội ông, một nữ kỳ thủ lừng danh một thời. Ông sợ đến mất ngủ, nhưng không nỡ đem đốt.',
          choices: [
            {
              label: 'Ngồi canh bàn cờ suốt đêm',
              hintVi: 'Có thể tận mắt thấy kẻ đi cờ, nếu không ngủ gật.',
              okVi: 'Canh ba, đèn dầu chợt cháy xanh. Một bóng tay thon gầy đeo vòng ngọc hiện trên mặt bàn, nhón một quân đen, ngập ngừng rất lâu mới đặt xuống. Ngươi nín thở, thấy cả bàn tay ấy run lên như đang chờ đối thủ đáp lời.',
              gains: ['insight'],
              check: { attr: 'wil', level: 'normal' },
              failVi: 'Gần sáng, mí mắt ngươi nặng trĩu và ngươi gục xuống bàn lúc nào không hay. Tỉnh dậy, một quân đen đã dời chỗ ngay dưới mũi ngươi. Chủ quán chỉ biết thở dài, bảo chi bằng đi hỏi mấy lão kỳ thủ ngoài bến.',
              next: 'night_watch',
              failNext: 'ask_around'
            },
            {
              label: 'Chép lại thế cờ đem đi hỏi',
              hintVi: 'Chậm mà chắc; người già trong vùng có thể nhận ra ván cờ này.',
              okVi: 'Ngươi trải giấy, chép từng quân đen trắng cùng vị trí của chúng, ghi cả những nước chủ quán còn nhớ từ những đêm trước. Tờ giấy đầy chấm mực, trông như một bản đồ sao lộn ngược.',
              gains: [],
              flag: 'copied_game_record',
              next: 'ask_around'
            },
            {
              label: 'Khuyên chủ quán cất bàn cờ',
              hintVi: 'Yên ổn ngay, nhưng điều dang dở vẫn nằm đó.',
              okVi: 'Chủ quán nghe lời, phủ khăn đỏ cất bàn cờ vào rương gỗ long não. Đêm ấy và những đêm sau trà lâu yên ắng. Chỉ có điều, thỉnh thoảng ông nghe trong rương tiếng lách cách rất khẽ, như ai gõ ngón tay chờ đợi.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        },
        night_watch: {
          textVi: 'Đêm sau ngươi lại ngồi canh, lần này đã quen với ngọn đèn xanh. Bàn tay đeo vòng ngọc đi thêm một nước rồi dừng hẳn, gõ nhẹ về phía quân trắng như mời. Chủ quán nấp sau bình phong, thì thào rằng bà nội ông từng hẹn đánh nốt một ván với người khách phương xa chưa bao giờ quay lại.',
          choices: [
            {
              label: 'Lần tìm dấu vết trong sổ quán',
              hintVi: 'Sổ khách cũ có thể còn ghi tên người năm xưa.',
              okVi: 'Trong cuốn sổ khách ố vàng, ngươi tìm thấy một dòng chữ mảnh: kiếm khách họ Lục, nợ một ván cờ, hẹn mùa đào năm sau. Bên cạnh có nét bút khác, run hơn, ghi thêm một chữ: chờ.',
              gains: ['insight'],
              next: 'ending'
            },
            {
              label: 'Ngồi yên quan sát lối cờ',
              hintVi: 'Có thể hiểu được lòng của bàn tay vô hình.',
              okVi: 'Ngươi không làm gì cả, chỉ nhìn. Mỗi lần bàn tay kia ngập ngừng, ngươi thấy rõ hơn lối cờ ấy: không tham đất, không ăn quân, chỉ chừa đường cho đối thủ. Đó là thế cờ của người chờ đợi chứ không phải người muốn thắng.',
              gains: ['rest'],
              next: 'ending'
            }
          ]
        },
        ask_around: {
          textVi: 'Ngoài bến sông, mấy lão kỳ thủ râu bạc ngồi dưới gốc liễu đánh cờ ăn lạc. Nghe ngươi kể, lão già nhất nheo mắt, bảo bà chủ trà lâu năm xưa từng bày dở một ván với một kiếm khách phương xa, người ấy lên đường đi Tây Vực rồi bặt tin. Lão gõ tẩu vào gốc cây: cờ dở thì người không yên.',
          choices: [
            {
              label: 'Hỏi lối cờ của kiếm khách',
              hintVi: 'Có thể đoán được nước trắng mà ván cờ đang chờ.',
              okVi: 'Lão kỳ thủ nhắm mắt nhớ lại, rồi bày bằng hạt lạc trên mặt đá: kiếm khách ấy đánh cờ như múa kiếm, nước nào cũng nhắm vào chỗ hở. Nhưng ván cuối với bà chủ quán, lão nhớ, gã ngồi rất lâu mà không nỡ hạ quân.',
              gains: ['insight'],
              check: { attr: 'int', level: 'easy' },
              failVi: 'Lão kỳ thủ nói nhiều mà lẫn lộn, hết chuyện ván cờ lại sang chuyện con cá chép năm nào lão câu được. Ngươi cảm ơn rồi quay về, trong đầu chỉ còn hình ảnh một người khách không nỡ hạ quân.',
              next: 'ending',
              failNext: 'ending'
            },
            {
              label: 'Mời các lão một bình rượu',
              hintVi: 'Rượu vào lời ra; tốn chút linh thạch nhưng được lòng người già.',
              okVi: 'Rượu ngấm, các lão thi nhau kể: bà chủ quán năm ấy đẹp như trăng rằm, kiếm khách thì ít nói, hai người đánh cờ từ chiều đến sáng mà chẳng ai chịu thắng. Lão già nhất vỗ vai ngươi, bảo từ nay ra bến cứ xưng là bạn rượu của lão.',
              gains: ['renown'],
              cost: 'coin',
              next: 'ending'
            }
          ]
        },
        ending: {
          textVi: 'Ngươi trở lại trà lâu khi đèn vừa lên. Bàn cờ gỗ mun nằm im, thế cờ dừng ở chỗ chỉ còn chờ quân trắng đáp. Chủ quán đặt vào tay ngươi một quân trắng lạnh như sương, bảo ông không đủ can đảm, xin ngươi quyết thay. Gió từ bến sông lùa vào, ngọn đèn chao nhẹ như có người vừa ngồi xuống phía bên kia bàn.',
          choices: [
            {
              label: 'Hạ quân theo bản thế cờ đã chép',
              hintVi: 'Dựa vào bản chép, tìm nước hòa mà người xưa chưa kịp hạ.',
              okVi: 'Ngươi trải bản chép, tìm ra nước duy nhất khiến cả hai bên cùng còn đường sống, rồi đặt quân trắng xuống. Ngọn đèn sáng bừng rồi dịu lại. Sáng hôm sau, quân đen mòn dấu tay nằm lăn bên mép bàn, không bao giờ tự đi nữa. Chủ quán trao nó cho ngươi, bảo bà ông hẳn muốn người kết thúc ván cờ giữ lấy.',
              gains: ['mercy', 'insight'],
              needs: 'copied_game_record',
              end: 'good'
            },
            {
              label: 'Đánh một nước của riêng ngươi',
              hintVi: 'Ván cờ sẽ đi tiếp, nhưng chưa chắc đi về nơi người xưa muốn.',
              okVi: 'Ngươi hạ quân trắng vào chỗ hiểm, một nước tấn công sắc bén. Đêm ấy quân đen lại đi, đêm sau nữa cũng vậy. Ván cờ không tàn mà có thêm một đối thủ. Chủ quán cười khổ, bảo từ nay ngươi phải ghé đánh cho xong.',
              gains: ['qi'],
              end: 'fair'
            },
            {
              label: 'Úp quân trắng, xin thua thay',
              hintVi: 'Kết thúc gọn gàng, nhưng người chờ có muốn thắng đâu.',
              okVi: 'Ngươi úp quân trắng xuống mặt bàn, cúi đầu nhận thua thay người khách không quay về. Bàn cờ im hẳn. Chủ quán ngủ ngon từ đêm ấy, nhưng mỗi khi lau bàn, ông vẫn thấy một vệt mờ như dấu tay ai còn đặt trên quân đen.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        }
      }
    },
    {
      code: 'central_earth_inkstick_writing_return',
      titleVi: 'Thỏi mực viết chữ Về',
      relic: 'central_earth_clamshell_inkstone',
      stages: {
        start: {
          textVi: 'Lô mực thỏi mua từ thương thuyền phương Đông vừa về một tiệm bút mực bên bến sông. Từ hôm đó, sáng nào ông chủ cũng thấy trên tờ giấy để qua đêm một chữ "Về" viết bằng mực xanh lục, nét run như sóng, dù nghiên đã đậy kín. Mùi tanh mặn thoảng quanh quầy. Khách sợ không dám ghé, ông chủ nửa muốn ném mực xuống sông, nửa tiếc vì đã trả giá cao.',
          choices: [
            {
              label: 'Mài thử thỏi mực lạ',
              hintVi: 'Có thể đọc được ý của mực, cũng có thể bị nó cuốn đi.',
              okVi: 'Ngươi nhỏ nước, mài chậm. Mực tan ra xanh như rong biển, và khi đầu bút chấm vào, tai ngươi ù đi tiếng sóng. Tay ngươi tự vẽ, không phải chữ Về mà là một bến cảng mái lầu cong, rặng san hô đỏ. Ngươi nhớ kỹ từng nét.',
              gains: ['qi'],
              check: { attr: 'wil', level: 'normal' },
              failVi: 'Mực vừa tan, một cơn mặn chát dâng lên cổ họng như vừa uống phải nước biển. Ngươi buông thỏi mực, tay còn run. Ông chủ đỡ ngươi ngồi, bảo thôi thì cùng tra sổ hàng xem lô mực này từ đâu mà ra.',
              next: 'harbor',
              failNext: 'check_ledger'
            },
            {
              label: 'Tra sổ nhập hàng của tiệm',
              hintVi: 'Biết gốc gác thì mới biết thứ mực này muốn gì.',
              okVi: 'Ngươi lật từng trang sổ dưới đèn, dò ngày tháng, tên thuyền, tên người bán, chép riêng ra một tờ. Ông chủ đứng bên gãi đầu, bảo từ ngày mở tiệm chưa ai đọc sổ của ông kỹ đến vậy.',
              gains: ['insight'],
              flag: 'knows_ink_origin',
              next: 'check_ledger'
            },
            {
              label: 'Mua rẻ cả lô mực đem bán',
              hintVi: 'Ông chủ đang muốn tống khứ; có nhà sưu tầm thích của lạ.',
              okVi: 'Ông chủ mừng rỡ bán rẻ cho ngươi. Ngươi đem lô mực đến bán cho một nhà sưu tầm thích của lạ, lời được một khoản. Mấy tháng sau nghe nói tường nhà ông ta chi chít chữ Về xanh lục, ông ta đã dọn đi nơi khác.',
              gains: ['greed'],
              end: 'fair'
            }
          ]
        },
        check_ledger: {
          textVi: 'Sổ nhập hàng chép rằng lô mực mua lại từ một thủy thủ say rượu ở Kim Lăng, gã bảo vớt được trong khoang một chiếc thuyền chìm của Hải Tộc. Kẹp giữa trang sổ là một mảnh vỏ trai ông chủ quên chưa vứt, lòng trong còn vương vệt xanh. Ở bến bên kia, một lão lái buôn quen đường xuống Long Cung đang ngồi uống trà.',
          choices: [
            {
              label: 'Đem vỏ trai hỏi lão lái buôn',
              hintVi: 'Người từng xuống Long Cung có thể nhận ra dấu vết này.',
              okVi: 'Lão lái buôn xoay mảnh vỏ trai dưới nắng, bảo đây là nghiên của thư lại Hải Tộc; họ mài mực bằng mực nang và tro đèn đáy biển, viết thư cho người thân trên cạn. Thỏi mực này, lão nói, là một bức thư chưa gửi xong.',
              gains: ['insight'],
              next: 'ending'
            },
            {
              label: 'Đặt thỏi mực vào nghiên vỏ trai',
              hintVi: 'Mực có thể yên lòng khi về đúng nghiên của nó.',
              okVi: 'Ngươi đặt thỏi mực vào lòng vỏ trai. Vừa chạm nước, mực tan mượt như chưa từng khô, mùi tanh đổi thành mùi gió biển sạch. Trên giấy, nét chữ Về không còn run nữa mà đều đặn, như người viết đã bình tâm.',
              gains: ['qi'],
              next: 'ending'
            }
          ]
        },
        harbor: {
          textVi: 'Hình bến cảng trong đầu ngươi rõ như vẽ: lầu mái cong, rặng san hô đỏ, cột đèn dựng bằng xương cá. Ông chủ tiệm nghe tả, giật mình bảo đó là bến của Hải Tộc dưới Thái Hồ, người trên cạn chỉ thấy khi nước rút thật sâu. Ngoài kia, nước sông hôm nay rút thấp lạ thường, lộ cả những bậc đá rêu xanh.',
          choices: [
            {
              label: 'Ra bờ nước chờ triều rút',
              hintVi: 'Có thể gặp người nhận thư, cũng có thể chỉ có gió lạnh.',
              okVi: 'Ngươi ngồi bên bờ đến khi trăng lên. Giữa lòng sông cạn, một cô gái tóc ướt đính vảy bạc hiện lên, nhìn thỏi mực trong tay ngươi rồi bật khóc: đó là thư cha nàng viết dở trước khi thuyền chìm. Nàng nhờ ngươi viết nốt, rồi khẽ đọc cho ngươi nghe những điều ông chưa kịp nói.',
              gains: ['insight'],
              cost: 'effort',
              flag: 'met_hair_family',
              next: 'ending'
            },
            {
              label: 'Vẽ lại bến cảng lên giấy',
              hintVi: 'Giữ lấy hình ảnh trước khi nó phai đi.',
              okVi: 'Ngươi vẽ lại bến cảng bằng chính thứ mực ấy. Bức vẽ vừa khô, mực trong thỏi bớt xanh hẳn, như đã trút được một phần nỗi nhớ. Ông chủ treo tranh lên vách, khách bắt đầu quay lại ngắm.',
              gains: ['rest'],
              next: 'ending'
            }
          ]
        },
        ending: {
          textVi: 'Đêm ấy ngươi ở lại tiệm. Thỏi mực đặt giữa bàn, bên cạnh tờ giấy trắng và cây bút lông. Ông chủ đã đi ngủ, chỉ còn tiếng sông vỗ ngoài thềm. Đến canh hai, chữ Về lại hiện lên, lần này có thêm một nét chấm nhỏ bên dưới, như đang chờ ai đó viết tiếp.',
          choices: [
            {
              label: 'Viết nốt thư theo lời cô gái',
              hintVi: 'Hoàn thành điều người đã khuất muốn gửi về.',
              okVi: 'Ngươi viết từng chữ cô gái đã đọc, nét nào cũng thấm mùi biển. Thư vừa xong, nàng hiện bên thềm nhận lấy, cúi chào rồi lặn vào dòng nước. Sáng ra thỏi mực đã tan hết, chỉ còn lại chiếc nghiên vỏ trai với vệt xanh không bao giờ khô; ông chủ bảo nó thuộc về ngươi.',
              gains: ['mercy'],
              needs: 'met_hair_family',
              end: 'good'
            },
            {
              label: 'Viết thư báo tin thuyền chìm',
              hintVi: 'Dựa vào sổ hàng, cho người dưới biển biết kết cục chuyến đi.',
              okVi: 'Ngươi viết rõ ngày thuyền chìm, nơi lô mực được vớt, tên người thủy thủ đã bán nó. Đặt thư cùng thỏi mực vào nghiên vỏ trai rồi thả xuống sông, từ đó không còn chữ Về nào nữa. Ít hôm sau, chiếc nghiên trôi dạt trở lại bến, sạch bong, chỉ còn vệt xanh lục; ông chủ tiệm trao nó cho ngươi.',
              gains: ['insight'],
              needs: 'knows_ink_origin',
              end: 'good'
            },
            {
              label: 'Viết đáp một chữ Ở',
              hintVi: 'Mời nỗi nhớ ở lại trên cạn; tiệm sẽ có thêm một chuyện lạ cho khách tò mò.',
              okVi: 'Ngươi viết bên dưới một chữ Ở. Sáng ra, chữ Về và chữ Ở nằm cạnh nhau như hai người ngồi chung bến. Mực thôi tanh, nhưng mỗi đêm vẫn viết thêm vài chữ, dần thành những dòng thơ về biển. Khách kéo đến đọc, tiệm đông hơn bao giờ hết.',
              gains: ['renown'],
              end: 'fair'
            },
            {
              label: 'Cất thỏi mực vào hộp kín',
              hintVi: 'Yên ổn cho tiệm, nhưng bức thư sẽ mãi dang dở.',
              okVi: 'Ngươi bọc thỏi mực trong giấy dầu, cất vào hộp gỗ, khóa lại. Đêm đêm không còn chữ nào hiện ra. Ông chủ thở phào, mời ngươi bữa cơm. Chỉ là thi thoảng, khi trời sắp mưa, quanh chiếc hộp lại thoảng mùi biển mặn.',
              gains: ['rest'],
              end: 'fair'
            }
          ]
        }
      }
    }
  ],

  ambient: [
    'Sương sớm còn đọng trên mái ngói ở {place}, một bà cụ quét lá đa trước hiên, tiếng chổi tre sột soạt đều như nhịp thở của cả dãy phố chưa thức giấc.',
    'Mấy đứa trẻ ở {place} ngồi xổm quanh một con dế chọi trong ống tre, nín thở như đang xem đại tướng ra trận, còn con dế thì chỉ mải rỉa râu.',
    'Khói bếp trộn hương lúa mới phả ra từ những ngõ nhỏ ở {place}. Ai đó đang hong cá khô trên sào, nắng chiều vàng như mật rỏ xuống từng chiếc vảy bạc.',
    'Ông đồ già ngồi viết câu đối thuê ở {place}, nét bút đậm nhạt như mây núi. Ông chẳng rao, chỉ thỉnh thoảng ngẩng lên nhìn trời rồi lại cúi xuống mài mực.',
    'Mưa bụi bay lất phất qua {place}, người gánh hàng rong kéo nón lá sụp xuống, tiếng rao bánh đúc vọng dài rồi tan vào tiếng nước chảy dưới gầm cầu đá.',
    'Khi màn đêm buông xuống {place}, đèn lồng đỏ nối nhau dọc mái hiên. Từ một gác nhỏ vọng ra tiếng đàn tranh, nhịp chậm như có người đang nhớ một dòng sông đã xa.'
  ]
};
