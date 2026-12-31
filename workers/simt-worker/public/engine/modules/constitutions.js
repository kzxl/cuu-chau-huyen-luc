/** Innate cultivator constitutions. Linh căn governs qi intake; thể chất is the body itself. */
import { mealMultiplier } from './cooking-data.js';

const TIER_LABEL = {
  mortal: 'Phàm phẩm',
  spirit: 'Linh phẩm',
  rare: 'Hiếm',
  sacred: 'Thánh phẩm',
};

const EFFECT_DEFAULTS = {
  stamina: 0,
  exp: 0,
  breakthrough: 0,
  toxicity: 1,
  combat: 0,
  fatigue: 1,
  demon: 1,
  lifespan: 0,
};

function trait(nameVi, plusVi, minusVi) {
  return { nameVi, plusVi, minusVi };
}

function special(labelVi, valueVi) {
  return { labelVi, valueVi };
}

function body(code, nameVi, tier, awakenRealm, descVi, effects = {}, tags = [], gift = null, rare = null) {
  return {
    code,
    nameVi,
    tier,
    tierVi: TIER_LABEL[tier],
    awakenRealm,
    descVi,
    effects: { ...EFFECT_DEFAULTS, ...effects },
    tags,
    trait: gift,
    extraVi: rare?.extraVi || '',
    special: rare?.special || null,
  };
}

function effectSides(effects) {
  const plus = [];
  const minus = [];
  if (effects.stamina > 0) plus.push('stamina');
  if (effects.stamina < 0) minus.push('stamina');
  if (effects.exp > 0) plus.push('exp');
  if (effects.exp < 0) minus.push('exp');
  if (effects.breakthrough > 0) plus.push('breakthrough');
  if (effects.breakthrough < 0) minus.push('breakthrough');
  if (effects.toxicity < 1) plus.push('toxicity');
  if (effects.toxicity > 1) minus.push('toxicity');
  if (effects.combat > 0) plus.push('combat');
  if (effects.combat < 0) minus.push('combat');
  if (effects.fatigue < 1) plus.push('fatigue');
  if (effects.fatigue > 1) minus.push('fatigue');
  if (effects.demon < 1) plus.push('demon');
  if (effects.demon > 1) minus.push('demon');
  if (effects.lifespan > 0) plus.push('lifespan');
  if (effects.lifespan < 0) minus.push('lifespan');
  return { plus, minus };
}

const MORTAL = [
  body('mortal_body', 'Phàm Thể', 'mortal', 0, 'Thân người thường, chưa nhuốm linh cơ.', { breakthrough: 1, stamina: -2 }, [], trait('Thân thường', 'Đột phá ổn hơn một bậc nhỏ', 'Thể lực kém người đã luyện cốt')),
  body('iron_bone', 'Cương Cốt Thể', 'mortal', 0, 'Xương cứng, chịu đòn tốt, hút khí hơi chậm.', { stamina: 8, combat: 2, exp: -0.02 }, [], trait('Cốt cứng', 'Chịu đòn và chiến lực tốt hơn', 'Hút khí chậm, tốc tu giảm')),
  body('supple_bone', 'Nhu Cốt Thể', 'mortal', 0, 'Gân mềm, dễ uốn theo công pháp, thân hơi yếu.', { exp: 0.02, stamina: -4 }, [], trait('Gân mềm', 'Dễ uốn theo công pháp, tốc tu tăng', 'Thân yếu, thể lực giảm')),
  body('thick_earth_body', 'Hậu Thổ Thể', 'mortal', 0, 'Đứng vững như đất, thể lực dày.', { stamina: 10, combat: 1, fatigue: 1.08 }, [], trait('Đứng đất', 'Thể lực dày, đứng vững', 'Thân nặng, đường xa mệt nhanh hơn')),
  body('light_body', 'Khinh Thân Thể', 'mortal', 0, 'Thân nhẹ, đi đường đỡ mệt.', { stamina: 4, fatigue: 0.9, combat: -1 }, [], trait('Thân nhẹ', 'Đi đường đỡ mệt', 'Chịu đòn kém, chiến lực giảm')),
  body('long_breath', 'Trường Tức Thể', 'mortal', 0, 'Hơi thở dài, hồi sức bền.', { stamina: 6, demon: 0.94, exp: -0.01 }, [], trait('Hơi dài', 'Hồi sức bền, tâm ma khó dậy', 'Tu khí chậm hơn một nhịp')),
  body('balanced_body', 'Bình Hòa Thể', 'mortal', 0, 'Khí huyết ôn hòa, ít lệch về một phía.', { breakthrough: 1, combat: -1 }, [], trait('Khí ôn', 'Đột phá ít lệch', 'Không có mũi nhọn chiến lực')),
  body('hardy_bone', 'Lao Cốt Thể', 'mortal', 0, 'Quen khổ dịch, chịu được đường xa.', { stamina: 7, exp: -0.015 }, [], trait('Chịu khổ', 'Đường xa vẫn còn sức', 'Tâm khó tĩnh, tốc tu chậm')),
  body('clear_bone', 'Thanh Cốt Thể', 'mortal', 0, 'Cốt cách thanh, hợp tĩnh tọa.', { exp: 0.02, stamina: -3 }, [], trait('Cốt thanh', 'Hợp tĩnh tọa, tốc tu tăng', 'Thể lực mỏng')),
  body('nourished_qi', 'Dưỡng Khí Thể', 'mortal', 0, 'Biết giữ một hơi linh khí mỏng.', { exp: 0.015, breakthrough: 1, stamina: -2 }, [], trait('Giữ khí', 'Giữ được một hơi linh khí, tu và đột phá lợi', 'Thể lực kém hơn')),
  body('turbid_body', 'Trọc Thể', 'mortal', 0, 'Tạp chất nhiều, đan dược dễ để lại độc.', { stamina: 3, toxicity: 1.12 }, [], trait('Trọc khí', 'Thể lực dày hơn người thường', 'Đan dược dễ để lại độc')),
  body('silent_bone', 'Mặc Cốt Thể', 'mortal', 0, 'Ít nói, thân chịu lạnh chịu đói.', { stamina: 5, breakthrough: 1, exp: -0.01 }, [], trait('Chịu lạnh', 'Chịu đói chịu lạnh, đột phá vững', 'Ít phát tiết, tốc tu chậm')),
];

const ELEMENTS = [
  ['metal', 'Kim', { combat: 3 }, 'Chiến lực +3', ['metal']],
  ['wood', 'Mộc', { exp: 0.03 }, 'Tốc tu +3%', ['wood']],
  ['water', 'Thủy', { breakthrough: 2 }, 'Đột phá +2', ['water']],
  ['fire', 'Hỏa', { combat: 3 }, 'Chiến lực +3', ['fire']],
  ['earth', 'Thổ', { stamina: 6 }, 'Thể lực +6', ['earth']],
  ['thunder', 'Lôi', { combat: 4 }, 'Chiến lực +4', ['thunder']],
  ['wind', 'Phong', { stamina: 4, fatigue: 0.94 }, 'Đi đường đỡ mệt', ['wind']],
  ['ice', 'Băng', { breakthrough: 2 }, 'Đột phá +2', ['ice', 'north']],
];

const ELEMENT_COST = {
  metal: { exp: -0.018, minusVi: 'Xương kim hút khí chậm' },
  wood: { stamina: -3, minusVi: 'Sinh cơ hao thể lực' },
  water: { combat: -1, minusVi: 'Thủy nhu, chiến lực kém' },
  fire: { toxicity: 1.06, minusVi: 'Hỏa khí dễ để lại độc' },
  earth: { exp: -0.015, minusVi: 'Thổ nặng, tốc tu chậm' },
  thunder: { demon: 1.08, minusVi: 'Lôi khí dễ động tâm ma' },
  wind: { combat: -1, minusVi: 'Thân phong khó đứng trận' },
  ice: { stamina: -3, minusVi: 'Hàn khí làm thân yếu' },
};

const FORMS = [
  ['bone', 'Cốt', 'Cốt trầm'],
  ['meridian', 'Mạch', 'Mạch hở'],
  ['qi', 'Khí Thể', 'Khí tạp'],
  ['pattern', 'Văn Thể', 'Văn nặng'],
  ['spirit', 'Linh Thể', 'Linh dao'],
  ['seal', 'Ấn Thể', 'Ấn hao'],
];

const SPIRIT = ELEMENTS.flatMap(([ecode, ename, giftFx, plusVi, etags]) => FORMS.map(([fcode, fname, formTrait]) => {
  const { minusVi, ...costFx } = ELEMENT_COST[ecode];
  return body(
    `${ecode}_${fcode}`,
    `${ename} ${fname}`,
    'spirit',
    0,
    `${ename} khí ngưng trong ${fname.toLowerCase()}, thân nghiêng về một mạch.`,
    { ...giftFx, ...costFx },
    etags,
    trait(`${ename} ${formTrait}`, plusVi, minusVi),
  );
}));

const REGIONAL = [
  body('north_wind_body', 'Hàn Phong Thể', 'spirit', 0, 'Sinh ra nơi gió bấc, chịu lạnh giỏi.', { stamina: 6, breakthrough: 1, combat: -1 }, ['north'], trait('Gió bấc', 'Chịu lạnh, đột phá vững nơi Bắc', 'Chiến lực kém khi giao đấu gần')),
  body('snow_bone', 'Tuyết Cốt', 'spirit', 0, 'Cốt như tuyết đọng, tâm tĩnh.', { breakthrough: 2, stamina: -2 }, ['north'], trait('Tuyết đọng', 'Tâm tĩnh, đột phá lợi', 'Thân lạnh, thể lực giảm')),
  body('ice_cocoon', 'Băng Tằm Thể', 'spirit', 0, 'Ẩn khí như tằm trong kén băng.', { exp: 0.03, fatigue: 1.08 }, ['north'], trait('Kén băng', 'Ẩn khí, tốc tu tăng', 'Ra kén thì mệt nhanh')),
  body('blazing_yang', 'Viêm Dương Thể', 'spirit', 0, 'Dương khí nóng, hợp phương Nam.', { combat: 3, toxicity: 1.05 }, ['south', 'fire'], trait('Dương nóng', 'Chiến ý phương Nam mạnh', 'Hỏa khí dễ để lại độc')),
  body('red_earth_body', 'Xích Thổ Thể', 'spirit', 0, 'Da thịt ấm như đất đỏ.', { stamina: 7, exp: -0.015 }, ['south', 'earth'], trait('Đất đỏ', 'Thể lực dày', 'Thổ nặng, tốc tu chậm')),
  body('spirit_rain_body', 'Linh Vũ Thể', 'spirit', 0, 'Hợp mưa rừng và dược khí.', { exp: 0.025, toxicity: 0.94, combat: -1 }, ['south', 'wood'], trait('Mưa rừng', 'Dược khí dễ vào thân', 'Chiến lực kém')),
  body('sea_tide_body', 'Hải Triều Thể', 'spirit', 0, 'Hơi thở lên xuống như thủy triều.', { stamina: 5, breakthrough: 1, exp: -0.01 }, ['east', 'water'], trait('Thủy triều', 'Hơi thở bền, đột phá theo nhịp', 'Tốc tu không đều, chậm hơn')),
  body('dragon_breath_body', 'Long Tức Thể', 'spirit', 0, 'Một hơi dài mang khí biển.', { stamina: 8, combat: 1, demon: 1.06 }, ['east'], trait('Hơi biển', 'Thể lực và chiến lực tăng', 'Khí biển dễ động tâm')),
  body('tide_yin_body', 'Triều Âm Thể', 'spirit', 0, 'Âm khí theo nước, hợp tĩnh công.', { exp: 0.03, combat: -1 }, ['east', 'water'], trait('Âm nước', 'Hợp tĩnh công, tốc tu tăng', 'Chiến lực kém')),
  body('sand_bone', 'Sa Cốt', 'spirit', 0, 'Xương khô rắn, chịu gió cát.', { stamina: 8, combat: 1, exp: -0.015 }, ['west'], trait('Gió cát', 'Chịu cát, thể lực dày', 'Tốc tu chậm')),
  body('gold_sand_body', 'Kim Sa Thể', 'spirit', 0, 'Kim khí lẫn trong cát.', { combat: 3, stamina: -2 }, ['west', 'metal'], trait('Cát kim', 'Chiến lực tăng', 'Thân khô, thể lực giảm')),
  body('buddha_bone', 'Phật Cốt', 'spirit', 0, 'Cốt cách thanh tịnh, tâm ma khó bám.', { breakthrough: 2, demon: 0.9, combat: -1 }, ['west'], trait('Thanh tịnh', 'Tâm ma khó bám, đột phá vững', 'Sát khí yếu, chiến lực giảm')),
  body('ley_body', 'Long Mạch Thể', 'spirit', 0, 'Thân cảm được long mạch dưới chân.', { exp: 0.03, breakthrough: 1, fatigue: 1.06 }, ['center'], trait('Long mạch', 'Cảm mạch đất, tu và đột phá lợi', 'Đứng lâu trên mạch thì mệt')),
  body('imperial_bone', 'Đế Cốt', 'spirit', 0, 'Khí độ ngay ngắn, hợp chính đạo.', { breakthrough: 1, combat: 1, exp: -0.01 }, ['center'], trait('Khí độ', 'Đột phá và chiến lực ngay ngắn', 'Giữ lễ nên tốc tu chậm')),
  body('mountain_river_body', 'Sơn Hà Thể', 'spirit', 0, 'Thân như một góc sơn hà, vững mà chậm.', { stamina: 9, exp: -0.02 }, ['center', 'earth'], trait('Sơn hà', 'Thân vững, thể lực dày', 'Chậm như núi, tốc tu giảm')),
];

const RARE = [
  body('sword_bone', 'Kiếm Cốt', 'rare', 0, 'Xương ngân như kiếm chưa tuốt.', { combat: 5, stamina: 2, exp: -0.02 }, ['sword'], trait('Kiếm chưa tuốt', 'Chiến lực và thể lực tăng', 'Sát khí làm tốc tu chậm'), { special: special('Kiếm uy', '+5') }),
  body('array_mark_body', 'Trận Văn Thể', 'rare', 1, 'Da thịt tự hiện văn trận khi linh khí chạy.', { breakthrough: 4, combat: -2 }, ['array'], trait('Văn trận', 'Đột phá vững nhờ văn trận', 'Ít hợp cận chiến'), { extraVi: 'Khi linh khí chạy, da thịt tự hiện một nét trận.' }),
  body('cauldron_body', 'Đan Đỉnh Thể', 'rare', 0, 'Bụng như đỉnh nhỏ, luyện đan ít để độc.', { toxicity: 0.7, exp: 0.02, stamina: -3 }, ['alchemy'], trait('Đỉnh nhỏ', 'Luyện đan ít để độc, tốc tu tăng', 'Bụng đỉnh hao thể lực'), { special: special('Đan hỏa', 'Độc ×0.70') }),
  body('myriad_beast_body', 'Vạn Thú Thể', 'rare', 1, 'Khí tức gần với linh thú.', { stamina: 6, combat: 2, breakthrough: -1 }, ['beast'], trait('Khí thú', 'Thể lực và chiến lực gần linh thú', 'Thú tính làm đột phá khó hơn'), { extraVi: 'Người tinh mắt nghe được một tiếng thú rất khẽ.' }),
  body('mystic_ice_body', 'Huyền Băng Thể', 'rare', 1, 'Hàn khí bẩm sinh, độ kiếp vững nơi lạnh.', { breakthrough: 4, stamina: 4, exp: -0.02 }, ['ice', 'north'], trait('Hàn bẩm sinh', 'Độ kiếp vững, thể lực tăng nơi lạnh', 'Hàn khí làm tốc tu chậm'), { special: special('Hàn tức', 'Đột phá +4') }),
  body('crimson_flame_body', 'Xích Viêm Thể', 'rare', 1, 'Hỏa chủng trong ngực, luyện hỏa lợi mà dễ sinh độc.', { combat: 4, toxicity: 1.15 }, ['fire', 'south'], trait('Hỏa chủng', 'Luyện hỏa và chiến lực lợi', 'Dễ sinh đan độc'), { extraVi: 'Ngực ấm hơn người thường, gặp lửa thì sáng.' }),
  body('pure_yang', 'Thuần Dương Thể', 'rare', 1, 'Dương khí thuần, chiến ý mạnh, dễ nóng.', { combat: 4, breakthrough: 2, demon: 1.1 }, ['yang'], trait('Dương thuần', 'Chiến ý và đột phá mạnh', 'Dễ nóng, tâm ma dậy nhanh hơn'), { special: special('Dương viêm', 'Tâm ma ×1.10') }),
  body('greater_yin', 'Thái Âm Thể', 'rare', 1, 'Âm khí tĩnh, hợp phù lục và tĩnh tọa.', { exp: 0.04, breakthrough: 2, combat: -2, demon: 0.82 }, ['yin'], trait('Âm tĩnh', 'Tốc tu và đột phá lợi khi tĩnh', 'Chiến lực kém'), { special: special('Tâm định', 'Tâm ma ×0.82') }),
  body('star_spirit_body', 'Tinh Thần Thể', 'rare', 1, 'Mắt sáng như sao, hợp xem thiên cơ.', { exp: 0.035, breakthrough: 2, stamina: -3 }, ['star'], trait('Mắt sao', 'Hợp xem thiên cơ, tu và đột phá lợi', 'Thân gầy, thể lực giảm'), { extraVi: 'Ban đêm mắt vẫn sáng hơn người thường.' }),
  body('dragon_blood', 'Long Huyết Thể', 'rare', 2, 'Một tia long huyết còn ngủ trong mạch.', { stamina: 10, combat: 4, toxicity: 1.08, lifespan: 4 }, ['dragon'], trait('Long huyết', 'Thể lực và chiến lực tăng khi huyết tỉnh', 'Huyết nóng dễ giữ độc'), { special: special('Thọ nguyên', '+4 năm') }),
  body('phoenix_mark', 'Phượng Văn Thể', 'rare', 2, 'Văn phượng ẩn dưới da, gặp lửa thì sáng.', { combat: 3, breakthrough: 3, fatigue: 1.08 }, ['fire'], trait('Văn phượng', 'Chiến lực và đột phá tăng khi văn sáng', 'Văn cháy làm mệt nhanh'), { extraVi: 'Gặp lửa, một nét phượng hiện dưới da rồi tắt.' }),
  body('nether_body', 'U Minh Thể', 'rare', 1, 'Thân gần cõi âm, chịu được khí lạnh lẽo.', { breakthrough: 3, toxicity: 0.9, stamina: -3 }, ['yin'], trait('Khí âm', 'Đột phá vững, độc khó bám', 'Thân gần cõi âm, thể lực giảm'), { extraVi: 'Đứng chỗ tối, khí tức khó bị người thường nhận ra.' }),
  body('thunder_mark_body', 'Lôi Đình Văn Thể', 'rare', 1, 'Văn lôi chạy dọc sống lưng.', { combat: 5, breakthrough: 1, demon: 1.1 }, ['thunder'], trait('Văn lôi', 'Chiến lực và đột phá tăng', 'Lôi văn dễ động tâm ma'), { special: special('Lôi uy', '+5') }),
  body('white_tiger_body', 'Bạch Hổ Thể', 'rare', 1, 'Sát khí kim phương, hợp chiến trận.', { combat: 6, exp: -0.02 }, ['metal'], trait('Sát kim', 'Hợp chiến trận, chiến lực cao', 'Sát khí cản tốc tu'), { special: special('Hổ sát', '+6') }),
  body('verdant_wood_body', 'Thanh Mộc Linh Thể', 'rare', 0, 'Sinh cơ như cây sau mưa, hồi thân nhanh.', { stamina: 12, toxicity: 0.92, combat: -1, fatigue: 0.88 }, ['wood'], trait('Sinh cơ', 'Hồi thân nhanh, độc khó ở lại', 'Ít sát khí, chiến lực giảm'), { special: special('Hồi thân', 'Mệt ×0.88') }),
  body('mechanism_body', 'Cơ Quan Thể', 'rare', 1, 'Khớp xương ăn ý như then máy.', { combat: 3, exp: 0.02, stamina: -3 }, ['qi'], trait('Then máy', 'Khớp ăn ý, chiến lực và tốc tu tăng', 'Then máy hao thể lực'), { extraVi: 'Khớp kêu rất khẽ khi vận khí, như then vừa khớp.' }),
];

const SACRED = [
  body('chaos_dao_body', 'Hỗn Độn Đạo Thể', 'sacred', 2, 'Ngũ hành chưa chia, ngủ đến khi trúc cơ.', { exp: 0.05, breakthrough: 4, combat: 3, stamina: 6, demon: 1.08 }, [], trait('Ngũ hành chưa chia', 'Tu, đột phá, chiến lực và thể lực cùng tăng khi đã tỉnh', 'Khí chưa chia nên tâm ma dễ dậy'), { special: special('Hỗn độn ý', 'Tốc tu +5%'), extraVi: 'Trước trúc cơ, người ngoài chỉ thấy một thân chưa rõ mạch.' }),
  body('primordial_saint_body', 'Hoang Cổ Thánh Thể', 'sacred', 3, 'Thánh thể thời hoang, thức tỉnh muộn và bị người dòm ngó.', { stamina: 16, combat: 8, breakthrough: 5, exp: -0.02 }, [], trait('Thánh thể hoang', 'Thể lực, chiến lực và đột phá rất dày', 'Thánh uy nặng, tốc tu chậm hơn'), { special: special('Thánh uy', 'Chiến lực +8') }),
  body('innate_dao_body', 'Tiên Thiên Đạo Thể', 'sacred', 2, 'Đạo thể bẩm sinh, hợp mọi pháp nhưng khó gặp.', { exp: 0.06, breakthrough: 5, stamina: -4 }, [], trait('Đạo bẩm sinh', 'Hợp mọi pháp, tốc tu và đột phá cao', 'Thân đạo mảnh, thể lực giảm'), { special: special('Đạo tức', 'Tốc tu +6%') }),
  body('nine_yin', 'Cửu Âm Thể', 'sacred', 2, 'Chín mạch âm, tĩnh đến mức người ngoài khó nhìn ra.', { exp: 0.05, breakthrough: 4, demon: 0.8, combat: -2 }, ['yin'], trait('Chín mạch âm', 'Tĩnh công lợi, tâm ma khó bám', 'Chiến lực kém'), { special: special('Âm mạch', 'Tâm ma ×0.80') }),
  body('nine_yang', 'Cửu Dương Thể', 'sacred', 2, 'Chín vòng dương, thân nóng như lò.', { combat: 7, breakthrough: 3, toxicity: 1.08, demon: 1.08 }, ['yang'], trait('Chín vòng dương', 'Chiến lực và đột phá mạnh', 'Thân nóng, độc và tâm ma dễ ở lại'), { special: special('Dương hoàn', 'Chiến lực +7') }),
  body('undying_metal_body', 'Bất Diệt Kim Thân', 'sacred', 3, 'Kim thân khó tổn, thức tỉnh khi kim đan thành.', { stamina: 18, combat: 6, exp: -0.025, lifespan: 6 }, [], trait('Kim thân', 'Khó tổn, thể lực và chiến lực dày', 'Kim nặng, tốc tu chậm'), { special: special('Thọ nguyên', '+6 năm'), extraVi: 'Khi đã tỉnh, vết thương ngoài da liền chậm mà chắc.' }),
  body('void_body', 'Hư Không Thể', 'sacred', 3, 'Thân như có chỗ trống cho hư không trú.', { breakthrough: 6, exp: 0.03, stamina: -4 }, [], trait('Chỗ trống', 'Đột phá và tốc tu lợi', 'Thân trống, thể lực giảm'), { special: special('Hư không ý', 'Đột phá +6') }),
  body('primordial_origin_body', 'Thái Sơ Thể', 'sacred', 3, 'Khí thái sơ còn sót, tốc tu rất cao khi đã tỉnh.', { exp: 0.07, breakthrough: 3, combat: -2 }, [], trait('Khí thái sơ', 'Tốc tu rất cao, đột phá lợi', 'Khí sơ chưa thành sát, chiến lực kém'), { special: special('Thái sơ tức', 'Tốc tu +7%') }),
  body('mixed_origin_body', 'Hỗn Nguyên Thể', 'sacred', 2, 'Một khối nguyên khí chưa tách âm dương.', { stamina: 8, exp: 0.04, combat: 4, breakthrough: 3, fatigue: 1.08 }, [], trait('Nguyên khí', 'Thể lực, tốc tu, chiến lực và đột phá cùng tăng', 'Khối khí nặng, mệt nhanh hơn'), { special: special('Nguyên khối', 'Thể lực +8') }),
  body('eternal_pill_body', 'Vạn Cổ Đan Thể', 'sacred', 2, 'Thân tựa lò đan sống, độc khó ở lại.', { toxicity: 0.55, exp: 0.03, breakthrough: 3, combat: -2 }, ['alchemy'], trait('Lò đan sống', 'Độc khó ở lại, tu và đột phá lợi', 'Thân lò không hợp chiến, chiến lực giảm'), { special: special('Đan thể', 'Độc ×0.55') }),
];

export const CONSTITUTIONS = [...MORTAL, ...SPIRIT, ...REGIONAL, ...RARE, ...SACRED];

const BY_CODE = new Map(CONSTITUTIONS.map((item) => [item.code, item]));
if (BY_CODE.size !== CONSTITUTIONS.length || new Set(CONSTITUTIONS.map((item) => item.nameVi)).size !== CONSTITUTIONS.length) {
  throw new Error('constitution codes and names must be unique');
}
if (new Set(CONSTITUTIONS.map((item) => item.trait?.nameVi)).size !== CONSTITUTIONS.length) {
  throw new Error('constitution traits must be unique');
}
for (const item of CONSTITUTIONS) {
  const sides = effectSides(item.effects);
  if (!item.trait?.nameVi || !item.trait?.plusVi || !item.trait?.minusVi) {
    throw new Error(`constitution ${item.code} needs a trait with both sides`);
  }
  if (sides.plus.length === 0 || sides.minus.length === 0) {
    throw new Error(`constitution ${item.code} needs both a gain and a cost`);
  }
  if ((item.tier === 'rare' || item.tier === 'sacred') && !item.extraVi && !item.special) {
    throw new Error(`rare constitution ${item.code} needs an extra line or a special stat`);
  }
}

const HERO_BODY = {
  cloud_array_master: 'array_mark_body',
  azure_dragon_lord: 'sword_bone',
  void_dao_lord: 'void_body',
  blood_fiend_lord: 'white_tiger_body',
  vermilion_zither_lord: 'phoenix_mark',
  moonflower_fairy: 'greater_yin',
  mysterious_heaven_master: 'innate_dao_body',
  white_dragon_swordsman: 'sword_bone',
  northern_hall_master: 'mystic_ice_body',
  pure_sword_lord: 'metal_seal',
  jade_sea_dragon_king: 'dragon_blood',
  nether_strategist: 'nether_body',
  medicine_king: 'cauldron_body',
  mechanism_maiden: 'mechanism_body',
  snow_sea_war_god: 'snow_bone',
  phoenix_fire_master: 'crimson_flame_body',
  thunder_marsh_berserker: 'thunder_mark_body',
  water_spirit_maiden: 'sea_tide_body',
  pill_isle_lord: 'eternal_pill_body',
  myriad_beast_lord: 'myriad_beast_body',
};

const ROLE_TAGS = {
  merchant: ['center'],
  sword: ['sword', 'metal'],
  scholar: ['star'],
  elder: ['earth'],
  youth: [],
  healer: ['alchemy', 'wood'],
  guard: ['metal'],
  monk: ['west'],
  beast: ['beast', 'south'],
};

export function findConstitution(code) {
  return BY_CODE.get(String(code || '')) ?? null;
}

function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickTier(roll) {
  if (roll < 50) return 'mortal';
  if (roll < 82) return 'spirit';
  if (roll < 96) return 'rare';
  return 'sacred';
}

function regionTags(regionVi) {
  const text = String(regionVi || '');
  const tags = [];
  if (/Bắc|Tuyết|Băng|Hàn/.test(text)) tags.push('north', 'ice');
  if (/Nam|Hoang|Nhiệt/.test(text)) tags.push('south');
  if (/Đông|Hải|Đảo/.test(text)) tags.push('east', 'water');
  if (/Tây|Sa|Vực|Côn/.test(text)) tags.push('west');
  if (/Trung|Hà|Kinh/.test(text)) tags.push('center');
  return tags;
}

function pickFrom(pool, seed) {
  return pool[seed % pool.length];
}

export function rollConstitution(seedText, { tier = null, tags = [] } = {}) {
  const seed = hash32(String(seedText));
  const chosenTier = tier || pickTier(seed % 100);
  let pool = CONSTITUTIONS.filter((item) => item.tier === chosenTier);
  const tagged = pool.filter((item) => tags.some((tag) => item.tags.includes(tag)));
  if (tagged.length > 0 && (seed % 3) !== 0) pool = tagged;
  return pickFrom(pool, seed >>> 3);
}

export function constitutionForHero(hero) {
  const code = HERO_BODY[hero?.code] || rollConstitution(`hero:${hero?.id ?? 0}`, { tier: 'rare' }).code;
  return findConstitution(code);
}

export function constitutionForLocal(city, slot, role) {
  const tags = [...regionTags(city?.regionVi), ...(ROLE_TAGS[role] || [])];
  return rollConstitution(`local:${city?.id ?? 0}:${slot}:${city?.code ?? ''}`, { tags });
}

function realmOf(state) {
  return Math.max(0, Math.trunc(Number(state?.cultivation?.realmTier) || 0));
}

export function isConstitutionAwake(item, realmTier) {
  return Boolean(item) && realmTier >= (item.awakenRealm || 0);
}

export function ensurePlayerConstitution(state) {
  if (!state?.player) return null;
  if (!findConstitution(state.player.constitutionCode)) {
    const seed = state.meta?.seed ?? `${state.meta?.campaignId ?? ''}|${state.player.name ?? ''}|${state.player.gender ?? ''}`;
    state.player.constitutionCode = rollConstitution(`player:${seed}:${state.player.gender ?? ''}`).code;
  }
  const item = findConstitution(state.player.constitutionCode);
  const awake = isConstitutionAwake(item, realmOf(state));
  const bonus = awake ? (item.effects.stamina || 0) : 0;
  const prev = Math.trunc(Number(state.player.constitutionStaminaBonus) || 0);
  if (bonus !== prev) {
    state.player.maxStamina = Math.max(40, (state.player.maxStamina ?? 120) - prev + bonus);
    state.player.constitutionStaminaBonus = bonus;
    state.player.stamina = Math.min(state.player.stamina ?? state.player.maxStamina, state.player.maxStamina);
  }
  state.player.constitutionLifespanBonus = awake ? (item.effects.lifespan || 0) : 0;
  return item;
}

export function constitutionEffects(state) {
  const item = ensurePlayerConstitution(state);
  if (!isConstitutionAwake(item, realmOf(state))) {
    return { ...EFFECT_DEFAULTS };
  }
  return item.effects;
}

export function constitutionExpMult(state) {
  return 1 + (constitutionEffects(state).exp || 0);
}

export function scalePillToxicity(state, gain) {
  const mult = (constitutionEffects(state).toxicity ?? 1) * mealMultiplier(state, 'toxicity');
  return Math.max(0, Math.round(Number(gain || 0) * mult));
}

export function scaleFatigueGain(state, delta) {
  const amount = Number(delta || 0);
  if (!(amount > 0)) return amount;
  const scale = (constitutionEffects(state).fatigue ?? 1) * mealMultiplier(state, 'fatigue');
  if (scale === 1) return amount;
  return Math.max(1, Math.round(amount * scale));
}

export function scaleHeartDemonGain(state, gain) {
  const amount = Number(gain || 0);
  if (!(amount > 0)) return amount;
  const scale = (constitutionEffects(state).demon ?? 1) * mealMultiplier(state, 'demon');
  if (scale === 1) return amount;
  return Math.max(1, Math.round(amount * scale));
}

function traitView(item, awakened) {
  if (!awakened) {
    return {
      traitName: 'Đặc tính chưa lộ',
      traitPlus: '',
      traitMinus: '',
      extra: '',
      specialLabel: '',
      specialValue: '',
    };
  }
  return {
    traitName: item.trait.nameVi,
    traitPlus: item.trait.plusVi,
    traitMinus: item.trait.minusVi,
    extra: item.extraVi || '',
    specialLabel: item.special?.labelVi || '',
    specialValue: item.special?.valueVi || '',
  };
}

/** Exact numbers behind a constitution, worded for the player. Neutral effects are left out. */
export function constitutionStatLines(item) {
  const { effects } = item;
  const signed = (value, unit = '') => `${value > 0 ? '+' : '−'}${Math.abs(value)}${unit}`;
  const percent = (ratio) => Math.round(ratio * 1000) / 10;
  return [
    ['Tốc độ tu luyện', percent(effects.exp), '%'],
    ['Điểm đột phá', effects.breakthrough, ''],
    ['Chiến lực', effects.combat, ''],
    ['Thể lực tối đa', effects.stamina, ''],
    ['Thọ nguyên', effects.lifespan, ' năm'],
    ['Mệt mỏi tích lũy', percent(effects.fatigue - 1), '%'],
    ['Tâm ma tích lũy', percent(effects.demon - 1), '%'],
    ['Đan độc tích lũy', percent(effects.toxicity - 1), '%'],
  ].filter(([, value]) => value !== 0).map(([label, value, unit]) => `${label} ${signed(value, unit)}`);
}

export function constitutionTraitLines(item) {
  return [
    `+ ${item.trait.plusVi}`,
    `− ${item.trait.minusVi}`,
    item.extraVi,
    item.special ? `${item.special.labelVi} ${item.special.valueVi}` : '',
  ].filter(Boolean);
}

export function playerConstitutionView(state) {
  const item = ensurePlayerConstitution(state);
  const awakened = isConstitutionAwake(item, realmOf(state));
  if (!awakened) {
    return {
      code: item.code,
      name: 'Thể chất đang ngủ',
      tierVi: item.tierVi,
      awakened: false,
      desc: `Thân này chưa tỉnh. Cần cảnh giới bậc ${item.awakenRealm} mới lộ rõ.`,
      stats: [],
      ...traitView(item, false),
    };
  }
  return {
    code: item.code,
    name: item.nameVi,
    tierVi: item.tierVi,
    awakened: true,
    desc: item.descVi,
    stats: constitutionStatLines(item),
    ...traitView(item, true),
  };
}

export function npcConstitutionLabel(code, known) {
  const item = findConstitution(code);
  if (!item) return 'Chưa rõ';
  if (!known && (item.tier === 'rare' || item.tier === 'sacred')) return 'Chưa nhìn ra';
  return item.nameVi;
}

export function npcConstitutionDetails(code, known) {
  const item = findConstitution(code);
  if (!item) return [];
  if (!known && (item.tier === 'rare' || item.tier === 'sacred')) return [];
  const rows = [
    { label: 'Đặc tính', value: `${item.trait.nameVi}: + ${item.trait.plusVi} · − ${item.trait.minusVi}` },
  ];
  if (item.extraVi) rows.push({ label: 'Dòng thêm', value: item.extraVi });
  if (item.special) rows.push({ label: 'Chỉ số đặc biệt', value: `${item.special.labelVi} ${item.special.valueVi}` });
  return rows;
}
