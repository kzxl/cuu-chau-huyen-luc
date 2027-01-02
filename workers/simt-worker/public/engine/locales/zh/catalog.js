import { CATEGORY_VI, ITEMS, RARITY_VI, RECIPES } from '../../modules/economy-data.js';
import { CITIES, CONTINENTS, CULTIVATION_TIERS, FACTIONS, MYSTIC_REALMS, WONDERS } from '../../core/world-data.js';
import { EQUIP_SLOTS } from '../../modules/equipment.js';
import { ELEMENT_LABELS } from '../../core/elements.js';
import { LEGEND_TIERS, QUALITY_TIERS } from '../../modules/gear-provenance.js';
import { GUILDS } from '../../modules/guilds.js';
import { DAO_PATHS, REPUTATION_TIERS } from '../../modules/character-data.js';

// Sino-Vietnamese (Hán-Việt) syllables map back to their Chinese characters, so most
// catalog names (already Xuanhuan compounds in Vietnamese) transliterate authentically.
const PHRASES = {
  'thanh tâm': '清心', 'thất tinh': '七星', 'tinh thiết': '精铁', 'tinh bàn': '星盘', 'tinh huyết': '精血',
  'huyền vũ': '玄武', 'vũ phiến': '羽扇', 'trúc tiêu': '竹箫', 'hồ lô': '葫芦', 'long diên': '龙涎',
  'thanh minh': '青冥', 'thiên niên': '千年', 'nguyệt hoa': '月华', 'phong mật': '蜂蜜', 'nguyên quặng': '原矿',
  'trữ vật': '储物', 'trà thang': '茶汤', 'hổ phách': '琥珀', 'hóa sát': '化煞',
  'trung nguyên': '中原', 'cửu châu': '九州', 'bát hoang': '八荒', 'tây vực': '西域', 'bắc cương': '北疆',
  'đông hải': '东海', 'nam hoang': '南荒', 'cửu u': '九幽', 'côn lôn': '昆仑', 'bồng lai': '蓬莱',
  'thục sơn': '蜀山', 'thục vực': '蜀域', 'lôi vực': '雷域', 'tu la': '修罗', 'viễn đông': '远东',
};
const SYLLABLES = {
  linh: '灵', điền: '田', trúc: '竹', lộ: '露', trà: '茶', vân: '云', cẩm: '锦', ti: '丝', hải: '海', tinh: '晶',
  diêm: '盐', dược: '药', thảo: '草', bạch: '白', thủy: '水', huyền: '玄', thiết: '铁', giáp: '甲', xích: '赤', diệm: '焰',
  mã: '马', trầm: '沉', hương: '香', dạ: '夜', minh: '明', châu: '珠', luyện: '炼', khí: '气', đan: '丹', hồi: '回',
  nguyên: '元', cơ: '基', tụ: '聚', ngọc: '玉', hỏa: '火', hoả: '火', băng: '冰', kiếm: '剑', phôi: '胚', thục: '蜀', sơn: '山',
  thái: '太', hộ: '护', thân: '身', phù: '符', đạo: '道', kinh: '经', tàn: '残', quyển: '卷', long: '龙', mảnh: '碎片',
  tán: '散', vụ: '雾', ngân: '银', tằm: '蚕', phá: '破', cảnh: '境', thanh: '青', tâm: '心', kết: '结', kim: '金',
  hóa: '化', hoá: '化', anh: '婴', mạch: '脉', độ: '渡', kiếp: '劫', mộc: '木', bối: '贝', quặng: '矿', sa: '沙', mạc: '漠',
  cam: '甘', hoa: '花', yêu: '妖', hạch: '核', hạ: '下', phẩm: '品', trung: '中', thiên: '天', lôi: '雷', nhẫn: '戒',
  đai: '带', ly: '离', ấn: '印', cửu: '九', tiêu: '霄', vũ: '羽', ngự: '御', phong: '风', độn: '遁', trận: '阵',
  ngũ: '五', hành: '行', bì: '皮', cốt: '骨', độc: '毒', nang: '囊', nham: '岩', phiến: '片', nha: '牙', thú: '兽',
  cổ: '古', hàn: '寒', lân: '鳞', vương: '王', huyết: '血', sương: '霜', hắc: '黑', đà: '驼', định: '定', giới: '戒',
  tử: '紫', phi: '飞', đao: '刀', văn: '纹', chùy: '锤', cân: '筋', tiên: '鞭', kích: '戟', đào: '桃', hạc: '鹤',
  bào: '袍', quy: '龟', thuẫn: '盾', lộc: '鹿', ngưu: '牛', đạp: '踏', ngoa: '靴', bát: '八', quái: '卦', kính: '镜',
  đàn: '檀', phật: '佛', thiền: '蝉', bội: '佩', trấn: '镇', hồn: '魂', hồ: '狐', đồng: '铜', tiểu: '小', đỉnh: '鼎',
  đại: '袋', kỳ: '旗', thất: '七', đăng: '灯', nguyệt: '月', luân: '轮', bàn: '盘', khốn: '困', tác: '索', giản: '简',
  lăng: '绫', liên: '莲', đài: '台', chi: '芝', nhân: '人', sâm: '参', tuyết: '雪', quả: '果', mật: '蜜', phượng: '凤',
  ngoại: '外', vẫn: '陨', sắc: '色', thổ: '土', bách: '百', tửu: '酒', nhục: '肉', phương: '方', ngưng: '凝', dung: '熔',
  dĩ: '以', thuần: '纯', sát: '煞', thang: '汤', mễ: '米', niên: '年',
  thành: '城', trấn: '镇', thôn: '村', cảng: '港', trại: '寨', quan: '关', ải: '隘', đảo: '岛', cốc: '谷', trạch: '泽',
  phủ: '府', đô: '都', điện: '殿', cung: '宫', tháp: '塔', đình: '亭', uyên: '渊', nhai: '崖', đỉnh: '顶', lĩnh: '岭',
  lâm: '林', nguyên: '原', hoang: '荒', bắc: '北', nam: '南', đông: '东', tây: '西', dương: '阳', âm: '阴', hoàng: '黄',
  xích: '赤', lam: '蓝', lục: '绿', u: '幽', minh: '冥', phật: '佛', phạm: '梵', thánh: '圣', thần: '神', đế: '帝',
  ma: '魔', quỷ: '鬼', anh: '英', hùng: '雄', thương: '商', ngư: '渔', tang: '桑', lạc: '落', bích: '碧', tuyền: '泉',
  lạc: '落', hà: '河', giang: '江', khê: '溪', vịnh: '湾', loan: '湾', giác: '角', trụ: '柱', thạch: '石', bảo: '宝',
  rèn: '锻', vẽ: '绘', chế: '制', đúc: '铸', may: '缝', thắp: '燃', khắc: '刻', bện: '编', dệt: '织', ghép: '拼', bùa: '符',
};
const NAME_OVERRIDES = {
  'Gạo Linh Điền': '灵田米', 'Dược Thảo Bạch Thủy': '白水药草', 'Kiếm Phôi Thục Sơn': '蜀山剑胚', 'Long Châu Mảnh': '龙珠碎片',
  'Linh Trà Vân Vụ': '云雾灵茶', 'Yêu Hạch Hạ Phẩm': '下品妖核', 'Yêu Hạch Trung Phẩm': '中品妖核', 'Nhẫn Trữ Vật': '储物戒',
  'Đai Trữ Vật': '储物袋', 'Thịt Yêu Thú': '妖兽肉', 'Cơm Linh Mễ': '灵米饭', 'Cháo Dược Thảo': '药草粥',
  'Thịt Nướng Hải Diêm': '海盐烤肉', 'Cơm Lam Thanh Trúc': '青竹筒饭', 'Canh Ngọc Lộ Linh Nhục': '玉露灵肉羹',
  'Hải Tinh Diêm': '海精盐', 'Linh Thú Đại': '灵兽袋', 'Trấn Hồn Linh': '镇魂铃', 'Rèn Kiếm Phôi Thục Sơn': '锻造蜀山剑胚',
  'Tụ Mảnh Long Châu': '聚合龙珠碎片', 'Chế Đai Da Yêu Thú': '制妖兽皮带', 'Rèn Nham Giáp Huyền Thiết': '锻造玄铁岩甲',
  'Vẽ Bùa Hộ Thân': '绘制护身符',
  'Vật Lạ Phủ Bụi': '尘封异物', 'Chìa Đồng Gỉ Sét': '锈蚀铜钥', 'Ngọc Giản Sứt Góc': '残角玉简',
  'Cuộn Giấy Ám Khói': '烟熏古卷', 'Lư Hương Sứt Miệng': '缺口香炉', 'Lệnh Bài Trúc Úa': '枯竹令牌',
  'Hạt Châu Đục Mờ': '浊雾宝珠', 'Khúc Xương Bọc Tro': '灰裹古骨',
  'Dẫn Yêu Hương': '引妖香', 'Huyết Tế Dẫn Yêu Phù': '血祭引妖符', 'Tầm Yêu Kính': '寻妖镜',
  'Hư Không Yêu Tủy': '虚空妖髓', 'Lôi Kỳ Lân Giác': '雷麒麟角', 'U Hải Giao Mặc': '幽海蛟墨',
  'Huyết Nguyệt Yêu Đan': '血月妖丹', 'Hắc Thiết Trọng Kiếm': '黑铁重剑', 'Thanh Trúc Phong Vân Kiếm': '青竹风云剑',
  'Thái Dương Thánh Giới': '太阳圣戒', 'Huyền Kính Cổ Ngọc': '玄镜古玉', 'Lục Sắc Tiểu Bình': '绿色小瓶',
  'Xuân Thu Huyền Thiền Bội': '春秋玄蝉佩', 'Sương Xám Đạo Bào': '灰雾道袍', 'Ảnh Quân Đoản Nhận': '影君短刃',
  'Thất Sắc Tiên Đan': '七色仙丹', 'Lôi Hỏa Nộ Đan': '雷火怒丹', 'Hồng Liên Linh Trà': '红莲灵茶',
};
const lexicon = { spirit: '灵', qi: '气', jade: '玉', sword: '剑', blade: '刃', armor: '甲', pill: '丹', herb: '草', flower: '花', tea: '茶', rice: '米', beast: '妖兽', core: '核', pearl: '珠', ring: '戒', belt: '带', talisman: '符', rune: '纹', thunder: '雷', fire: '火', frost: '寒', ice: '冰', wind: '风', cloud: '云', mist: '雾', dragon: '龙', ancient: '古', dark: '玄', iron: '铁', silver: '银', gold: '金', crystal: '晶', stone: '石', wood: '木', water: '水', earth: '土', moon: '月', void: '虚', mount: '坐骑', incense: '香', storage: '纳物', master: '宗师', seal: '印', cultivation: '修行', guild: '会', meal: '膳', broth: '羹', soup: '汤', powder: '散', blood: '血', bone: '骨', scale: '鳞', sea: '海', salt: '盐', bamboo: '竹', dew: '露', silk: '丝' };
const codeWords = (code) => String(code).toLowerCase().split(/[_-]+/).map((part) => lexicon[part] || part).join('');

/** Transliterates a Hán-Việt name to Chinese; falls back to the code lexicon when a syllable is unknown. */
export function hanVietToZh(nameVi, code = '') {
  const raw = String(nameVi ?? '').normalize('NFC').trim();
  if (NAME_OVERRIDES[raw]) return NAME_OVERRIDES[raw];
  const parts = raw.toLowerCase().split(/\s+/).filter(Boolean);
  let out = '';
  for (let i = 0; i < parts.length; i += 1) {
    const pair = `${parts[i]} ${parts[i + 1] ?? ''}`;
    if (PHRASES[pair]) { out += PHRASES[pair]; i += 1; continue; }
    const han = SYLLABLES[parts[i]];
    if (!han) return codeWords(code || raw) || raw;
    out += han;
  }
  return out || codeWords(code) || raw;
}

const keyed = (rows, key, value) => Object.fromEntries(rows.map((row) => [row[key], value(row)]));
const realmNames = ['凡人', '炼气', '筑基', '金丹', '元婴', '化神'];
const slotNames = { sword: '兵刃', armor: '护甲', mount: '坐骑', incense: '灵香', pearl: '宝珠', ring: '戒指', belt: '腰带' };
const legendNames = { unknown: '无名', notable: '小有名气', renowned: '名扬一洲', divine: '天下神兵' };
const qualityNames = { standard: '凡品', fine: '精制', masterwork: '宗师佳作', legendary: '传世神品' };
const guildNames = {
  alchemist_guild: ['丹鼎公会', '炼药师'], forger_guild: ['神兵公会', '炼器与符箓'],
  gatherer_guild: ['百草灵农会', '采药与开矿'], formation_guild: ['天机阵盟', '阵法与万宝'],
};
const daoNames = {
  sword: ['剑修', '以剑入道'], alchemy: ['丹修', '以丹证道'], merchant: ['商修', '财道通天'], formation: ['阵修', '奇门阵法'],
  forging: ['器修', '以器证道'], talisman: ['符修', '一符镇天'], beast: ['灵植御兽', '万兽灵田'], body: ['体修', '以力证道'],
};
const factionNames = {
  1: '天道圣庭', 2: '太玄道宗', 3: '北玄魔殿', 4: '蜀山剑宗', 5: '东海龙宫盟', 6: '西荒血煞门',
  7: '昆仑仙盟', 8: '南荒万妖谷', 9: '雾隐诸神殿', 10: '星沙月盟', 11: '梵音佛国', 12: '羽蛇雷鸟盟',
};
const continentNames = {
  central_earth: '中土九州', far_north: '极北雪原', sacred_chant: '梵音佛土', myriad_isles: '南冥万岛',
  star_sands: '星沙大漠', mist_hidden: '雾隐古陆', crimson_sun: '赤阳大陆', thunder_plain: '雷鸟神洲',
  feathered_serpent: '羽蛇林洲', primordial_wilds: '洪荒石洲', endless_night: '永夜冰渊',
};
const regionNames = {
  'Trung Nguyên': '中原', 'Quan Trung': '关中', 'Ký Châu': '冀州', 'U Châu': '幽州',
  'Thanh Châu': '青州', 'Dự Châu': '豫州', 'Từ Châu': '徐州', 'Kinh Châu': '荆州',
  'Giang Hạ': '江夏', 'Giang Đông': '江东', 'Ích Châu': '益州', 'Nam Dương': '南阳',
  'Hoài Nam': '淮南', 'Tịnh Châu': '并州', 'Lương Châu': '凉州', 'Nam Hoang': '南荒',
  'Tây Vực': '西域', 'Bắc Cương': '北疆', 'Đông Hải': '东海', 'Thục Vực': '蜀域',
  'Lôi Vực': '雷域', 'Tu La Mạc': '修罗漠', 'Viễn Đông': '远东', 'Cửu U': '九幽',
  'Côn Lôn': '昆仑', 'Bồng Lai': '蓬莱', 'Cực Bắc': '极北', 'Phạm Âm': '梵音',
  'Nam Minh': '南冥', 'Tinh Sa': '星沙', 'Vụ Ẩn': '雾隐', 'Xích Dương': '赤阳',
  'Lôi Nguyên': '雷原', 'Vũ Xà': '羽蛇', 'Hồng Hoang': '洪荒', 'Vĩnh Dạ': '永夜',
};
const repNames = { 1: '无名散修', 2: '江湖新秀', 3: '灵地名士', 4: '宗门真传', 5: '八荒剑尊', 6: '九州尊者' };
const rarityNames = { common: '凡品', uncommon: '黄品', rare: '玄品', epic: '地品', legendary: '天品' };
const categoryNames = {
  grain: '灵米', tea: '灵茶', silk: '灵丝', salt: '灵盐', herb: '灵草',
  armor: '护甲', mount: '灵兽', incense: '灵香', gem: '珠玉', pill: '丹药',
  ore: '灵矿', weapon: '法器', talisman: '符箓', scripture: '道经', relic: '异宝',
  ring: '储物戒', belt: '储物袋', beastpart: '妖材', dish: '灵膳',
  treasure: '奇珍', wine: '灵酒', curio: '奇物',
};

const CITY_ZH = {
  1: '天京仙城', 2: '西都玄关', 3: '北邺灵城', 4: '桃溪仙镇', 5: '黄沙符城', 6: '清海道港', 7: '玄昌城', 8: '寒朔冰隘',
  9: '东岳城', 10: '湘江道府', 11: '赤炎渡', 12: '云梦灵泽', 13: '金陵海港', 14: '云中剑关', 15: '锦官剑城', 16: '白水药城',
  17: '淮阳商府', 18: '太行铁寨', 19: '玉沙边城', 20: '南越灵港', 21: '敦煌灵城', 22: '玉门仙关', 23: '天山冰城', 24: '菩提镇',
  25: '燕然古寨', 26: '玄冰港', 27: '辽东神木', 28: '扶桑灵港', 29: '舟山海市', 30: '瀛洲丹城', 31: '琉球珍珠', 32: '南诏古都',
  33: '十万山寨', 34: '百越玉城', 35: '琼州炎岛', 36: '蜀山剑城', 37: '雪海寒城', 38: '雷泽仙镇', 39: '血沙古城', 40: '青鸾道府',
  41: '珊瑚龙城', 42: '黑水冥城', 43: '天机阁城', 44: '万丹谷城', 45: '青牛村', 46: '竹溪村', 47: '鱼龙村', 48: '白杨村',
  49: '绿洲村', 50: '百草村', 51: '雪山灵谷', 52: '楼兰古镇', 53: '黑龙山寨', 54: '青丘灵镇', 55: '太白剑谷', 56: '万兽灵林',
  57: '幽冥玄渡', 58: '凤凰火岭', 59: '方丈仙岛', 60: '碧落海城', 61: '极光冰寨', 62: '冰镜灵湖镇', 63: '冰火崖城', 64: '万里铁山寨',
  65: '万灯圣城', 66: '白玉陵城', 67: '灵鹫佛镇', 68: '香料大港', 69: '狮吼岛国', 70: '莲塔神城', 71: '万塔红原', 72: '龙湾玉镇',
  73: '万商海市', 74: '龙炎火岛', 75: '丁香岛', 76: '空中花城', 77: '红岩古城', 78: '彗星圆城', 79: '百柱王都', 80: '蓝顶商城',
  81: '神山圣城', 82: '永恒斗城', 83: '两海金门', 84: '巨石雾岛', 85: '冰火露岛', 86: '狭湾战寨', 87: '黑森古堡', 88: '水上花城',
  89: '金顶雪城', 90: '日轮神城', 91: '金沙书城', 92: '火原雪山寨', 93: '雷雾瀑城', 94: '猴面灵岛', 95: '风暴海角', 96: '雷鸟大瀑',
  97: '大峡谷寨', 98: '野牛大原', 99: '巨杉林镇', 100: '金雪边寨', 101: '海盗湾', 102: '羽蛇神城', 103: '湖心帝都', 104: '云顶古城',
  105: '黑河林城', 106: '天镜盐湖', 107: '天涯火地', 108: '赤岩圣地', 109: '珊瑚长城', 110: '长白云岛', 111: '石人孤岛', 112: '火神群岛',
  113: '永夜冰台', 114: '猛犸骨寨', 115: '金池刀城', 116: '虎潮林镇',
  117: '长屋雨林寨', 118: '乳香古港', 119: '夕阳海都', 120: '石心圣镇', 121: '黑木铜王城', 122: '古丘河城',
  123: '枫叶海港', 124: '骑风草原镇', 125: '极乐鸟寨', 126: '金帆歌港', 127: '鲸骨寒港', 128: '火心冰寨',
  129: '鲸歌港', 130: '蓝冰市', 131: '望北寨', 132: '蒸汽裂寨',
  133: '雪鹿台寨', 134: '灰冰望城', 135: '白狼雪镇', 136: '琥珀松寨', 137: '黑铁渡镇', 138: '东翼寒城',
  139: '雷柱石寨', 140: '铜松海镇', 141: '熊爪山寨', 142: '红枫河城', 143: '古符秦城', 144: '沉月海镇',
  145: '雷崖古港', 146: '白杨古城', 147: '雾月道镇', 148: '黑曜崖城', 149: '日芦古渡', 150: '赤沙望寨',
  151: '盐井绿洲', 152: '碧井林镇', 153: '飞瀑崖城', 154: '藤玉古市', 155: '蓝冰山寨', 156: '风蚀古寨',
  157: '月井沙镇', 158: '观星驿城', 159: '无忧林镇', 160: '万钟崖镇', 161: '黄土台寨', 162: '石柱海港',
  163: '红树水镇', 164: '千鸟灵岛',
};
const WONDER_ZH = {
  heaven_capital: '天京云城', jade_pool_lake: '瑶池雪影', crescent_grotto: '月牙天窟', three_immortal_isles: '三山海市',
  myriad_sword_cliff: '万剑云崖', underworld_lanterns: '冥河灯影', red_cliff_fire: '赤崖火影', cloud_dream_mirror: '云梦水镜',
  undersea_dragon_gate: '海底龙门', aurora_dance: '极光舞曲', white_jade_tomb: '白玉情陵', lotus_temple: '莲花神殿',
  dragon_bay_isles: '千岛龙湾', hanging_gardens: '空中花园', rose_rock_treasury: '红岩宝库', cloud_cliff_temple: '云崖神殿',
  eternal_arena: '永恒斗场', floating_stones: '巨石天阵', narrow_fjord: '狭湾神树', sun_disk: '日轮神门',
  inverted_roots: '倒生天根道', thunderbird_falls: '雷鸟马蹄瀑', feathered_serpent_tower: '羽蛇神塔', cloud_summit_city: '云顶七城',
  red_rock_sacred: '赤岩圣山', stone_watchers_sea: '石人望海', ice_dragon_cliff: '冰龙绝壁', whale_song_arch: '鲸歌冰拱',
};
const REALM_ZH = {
  jade_pool_peak: '昆仑瑶池', immortal_mist_isle: '蓬莱仙岛', northern_sea_abyss: '北冥玄渊', myriad_beast_spirit_valley: '万妖灵谷',
  vermilion_volcano: '朱雀炎山', eastern_peak_altar: '泰山封禅坛', southern_ridge_grotto: '终南洞天', eastern_sea_dragon_palace: '东海龙宫',
  jade_sword_pavilion: '蜀山剑阁', starfall_desert: '星陨古沙漠', broken_sky_pillar: '不周山断柱', square_peak_isle: '方丈仙山',
  returning_ruin_maelstrom: '归墟海眼', nether_spring_valley: '幽冥黄泉谷', white_tiger_desert: '白虎煞漠', fox_hill_realm: '青丘狐国',
  purple_star_terrace: '紫微星台', divine_farmer_garden: '神农百草园', thunder_pool: '九霄雷池', asura_battlefield: '修罗古战场',
  azure_luan_peak: '青鸾凤岭', azure_sea_gate: '碧落海门', nine_nether_river: '九幽冥河', heavenly_alchemy_peak: '天丹古鼎',
  aurora_river: '极光天河', sun_ring_gate: '日轮星门', gods_hall: '神山众神殿', world_tree: '世界树',
  hanging_garden: '天空药园', vulture_peak: '灵鹫法会', naga_lake: '那伽水府', dragon_descent_bay: '龙降玉湾',
  sunken_kingdom: '沉海古国', thunderbird_tower: '雷鸟石塔', feathered_cenote: '羽蛇圣井', golden_lake: '黄金隐国',
  sky_mirror: '天镜无极', dreamtime_rock: '梦时古境', polar_dragon_sleep: '冰龙眠渊', eye_of_sand: '流沙之眼',
  mammoth_graveyard: '巨象万年葬', sumeru_peak: '须弥灵山', great_lizard_isle: '巨蜥龙岛', thousand_pillar_sands: '千柱沙城',
  bull_king_maze: '牛王迷宫', silver_ape_forest: '古猿雨林', aeon_stone_chasm: '纪元石渊', lost_plateau: '失落台地',
  basalt_water_city: '玄武水城', under_ice_lake: '冰下冥湖', singing_ice_gate: '冰歌之门', eternal_night_throne: '永夜帝渊',
  feathered_sun_sanctum: '羽蛇天墟',
  white_wolf_peak: '白狼雪顶', volcanic_frost_rift: '冰火地裂', east_wing_storm_eyrie: '东翼雷巢',
  giant_bear_totem_glade: '巨熊图腾谷', sunken_moon_mirror: '沉月古镜', mirage_bell_ruin: '幻境钟废',
  obsidian_sun_crater: '黑曜日坑', thousand_bell_grotto: '千钟石窟', jade_reef_labyrinth: '碧礁迷宫',
  emerald_serpent_cenote: '碧蛇天坑', dream_monolith_mesa: '梦石古台',
};

export const CATALOG = {
  items: keyed(ITEMS, 'code', (x) => ({ name: hanVietToZh(x.nameVi, x.code), category: x.category })),
  recipes: keyed(RECIPES, 'code', (x) => ({ name: hanVietToZh(x.nameVi, x.code) })),
  realms: keyed(CULTIVATION_TIERS, 'tier', (x) => ({ name: realmNames[x.tier] || x.nameHan || `第${x.tier}境` })),
  elements: Object.fromEntries(Object.entries(ELEMENT_LABELS.zh).map(([code, name]) => [code, { name }])),
  slots: keyed(EQUIP_SLOTS, 'key', (x) => ({ name: slotNames[x.key] || codeWords(x.key) })),
  legendTiers: keyed(LEGEND_TIERS, 'code', (x) => ({ name: legendNames[x.code] || codeWords(x.code) })),
  qualityTiers: keyed(Object.values(QUALITY_TIERS), 'code', (x) => ({ name: qualityNames[x.code] || codeWords(x.code) })),
  guilds: keyed(GUILDS, 'code', (x) => ({ name: guildNames[x.code]?.[0] || hanVietToZh(x.nameVi, x.code), role: guildNames[x.code]?.[1] || hanVietToZh(x.roleVi || x.nameVi, x.code) })),
  daoPaths: keyed(DAO_PATHS, 'code', (x) => ({ name: daoNames[x.code]?.[0] || `${codeWords(x.code)}修`, title: daoNames[x.code]?.[1] || hanVietToZh(x.titleVi, x.code) })),
  factions: keyed(FACTIONS, 'id', (x) => ({ name: factionNames[x.id] || hanVietToZh(x.nameVi, x.code || String(x.id)) })),
  cities: keyed(CITIES, 'id', (x) => ({ name: CITY_ZH[x.id] || hanVietToZh(x.nameVi, x.code), region: regionNames[x.regionVi] || x.regionVi || '' })),
  continents: keyed(CONTINENTS, 'code', (x) => ({ name: continentNames[x.code] || x.nameHan || x.nameVi })),
  mysticRealms: keyed(MYSTIC_REALMS, 'code', (x) => ({ name: REALM_ZH[x.code] || x.nameHan || hanVietToZh(x.nameVi, x.code) })),
  wonders: keyed(WONDERS, 'code', (x) => ({ name: WONDER_ZH[x.code] || hanVietToZh(x.nameVi, x.code) })),
  reputations: keyed(REPUTATION_TIERS, 'tier', (x) => ({ name: repNames[x.tier] || hanVietToZh(x.titleVi) })),
  rarities: Object.fromEntries(Object.entries(RARITY_VI).map(([code]) => [code, { name: rarityNames[code] || code }])),
  categories: Object.fromEntries(Object.entries(CATEGORY_VI).map(([code]) => [code, { name: categoryNames[code] || code }])),
  seasons: { spring: { name: '春' }, summer: { name: '夏' }, autumn: { name: '秋' }, winter: { name: '冬' } },
  subStages: { early: { name: '初期' }, mid: { name: '中期' }, late: { name: '后期' }, peak: { name: '圆满' } },
};
