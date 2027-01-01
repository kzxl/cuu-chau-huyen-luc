import { ITEMS, RECIPES } from '../../modules/economy-data.js';
import { CULTIVATION_TIERS, FACTIONS } from '../../core/world-data.js';
import { EQUIP_SLOTS } from '../../modules/equipment.js';
import { ELEMENT_LABELS } from '../../core/elements.js';
import { LEGEND_TIERS, QUALITY_TIERS } from '../../modules/gear-provenance.js';
import { GUILDS } from '../../modules/guilds.js';
import { DAO_PATHS } from '../../modules/character-data.js';

// Sino-Vietnamese (Hán-Việt) syllables map back to their Chinese characters, so most
// catalog names (already Xuanhuan compounds in Vietnamese) transliterate authentically.
// Multi-syllable phrases resolve homophones (tinh 晶/精/星, thanh 青/清, vũ 羽/武 ...).
const PHRASES = {
  'thanh tâm': '清心', 'thất tinh': '七星', 'tinh thiết': '精铁', 'tinh bàn': '星盘', 'tinh huyết': '精血',
  'huyền vũ': '玄武', 'vũ phiến': '羽扇', 'trúc tiêu': '竹箫', 'hồ lô': '葫芦', 'long diên': '龙涎',
  'thanh minh': '青冥', 'thiên niên': '千年', 'nguyệt hoa': '月华', 'phong mật': '蜂蜜', 'nguyên quặng': '原矿',
  'trữ vật': '储物', 'trà thang': '茶汤', 'hổ phách': '琥珀', 'hóa sát': '化煞',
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
  // Native Vietnamese crafting verbs used by recipe names.
  rèn: '锻', vẽ: '绘', chế: '制', đúc: '铸', may: '缝', thắp: '燃', khắc: '刻', bện: '编', dệt: '织', ghép: '拼', bùa: '符',
};
// Names whose Vietnamese word order differs from Chinese, or that use native Vietnamese nouns.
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
const factionNames = { 1: '天道圣庭', 2: '太玄道宗', 3: '北玄魔殿', 4: '蜀山剑宗', 5: '东海龙宫盟', 6: '西荒血煞门', 7: '昆仑仙盟', 8: '南荒万妖谷' };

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
};
