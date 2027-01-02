import { CATEGORY_VI, ITEMS, RARITY_VI, RECIPES } from '../../modules/economy-data.js';
import { CITIES, CONTINENTS, CULTIVATION_TIERS, FACTIONS, MYSTIC_REALMS, WONDERS } from '../../core/world-data.js';
import { EQUIP_SLOTS } from '../../modules/equipment.js';
import { ELEMENT_LABELS } from '../../core/elements.js';
import { LEGEND_TIERS, QUALITY_TIERS } from '../../modules/gear-provenance.js';
import { GUILDS } from '../../modules/guilds.js';
import { DAO_PATHS, REPUTATION_TIERS } from '../../modules/character-data.js';

const words = (code) => String(code).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const keyed = (rows, key, value) => Object.fromEntries(rows.map((row) => [row[key], value(row)]));
const tiers = { unknown: 'Nameless', notable: 'Notable', renowned: 'Continent-Renowned', divine: 'Peerless Divine Arms' };
const qualities = { standard: 'Ordinary', fine: 'Fine', masterwork: 'Masterwork', legendary: 'Legendary' };
const realmNames = ['Mortal', 'Qi Refining', 'Foundation Establishment', 'Golden Core', 'Nascent Soul', 'Spirit Transformation'];
const factionNames = {
  1: 'Heavenly Dao Court', 2: 'Supreme Mystery Sect', 3: 'Northern Mystic Hall', 4: 'Shushan Sword Sect',
  5: 'East Sea Dragon League', 6: 'West Wilds Blood Gate', 7: 'Kunlun Immortal League', 8: 'Southern Beast Valley',
  9: 'Mist-Hidden Pantheon', 10: 'Star Sand Crescent League', 11: 'Sacred Chant Realm', 12: 'Thunder Serpent Alliance',
};
const continentNames = {
  central_earth: 'Central Nine Provinces', far_north: 'Far North Snowfield', sacred_chant: 'Sacred Chant Land',
  myriad_isles: 'Southern Myriad Isles', star_sands: 'Star Sand Desert', mist_hidden: 'Mist-Hidden Ancient Land',
  crimson_sun: 'Crimson Sun Continent', thunder_plain: 'Thunderbird Realm', feathered_serpent: 'Feathered Serpent Realm',
  primordial_wilds: 'Primordial Stone Realm', endless_night: 'Endless Night Abyss',
};
const regionNames = {
  'Trung Nguyên': 'Central Plains', 'Quan Trung': 'Guanzhong', 'Ký Châu': 'Jizhou', 'U Châu': 'Youzhou',
  'Thanh Châu': 'Qingzhou', 'Dự Châu': 'Yuzhou', 'Từ Châu': 'Xuzhou', 'Kinh Châu': 'Jingzhou',
  'Giang Hạ': 'Jiangxia', 'Giang Đông': 'Jiangdong', 'Ích Châu': 'Yizhou', 'Nam Dương': 'Nanyang',
  'Hoài Nam': 'Huainan', 'Tịnh Châu': 'Bingzhou', 'Lương Châu': 'Liangzhou', 'Nam Hoang': 'Southern Wilds',
  'Tây Vực': 'Western Regions', 'Bắc Cương': 'Northern Frontier', 'Đông Hải': 'East Sea', 'Thục Vực': 'Shushan Domain',
  'Lôi Vực': 'Thunder Realm', 'Tu La Mạc': 'Asura Desert', 'Viễn Đông': 'Far East', 'Cửu U': 'Nine Nether',
  'Côn Lôn': 'Kunlun', 'Bồng Lai': 'Penglai', 'Cực Bắc': 'Far North', 'Phạm Âm': 'Sacred Chant',
  'Nam Minh': 'Southern Isles', 'Tinh Sa': 'Star Sands', 'Vụ Ẩn': 'Mist-Hidden', 'Xích Dương': 'Crimson Sun',
  'Lôi Nguyên': 'Thunder Plain', 'Vũ Xà': 'Feathered Serpent', 'Hồng Hoang': 'Primordial Wilds', 'Vĩnh Dạ': 'Endless Night',
};
const repNames = { 1: 'Nameless Rogue', 2: 'Rising Wanderer', 3: 'Spirit-Land Notable', 4: 'Sect True Disciple', 5: 'Eight Wastes Sword Venerable', 6: 'Nine Provinces Sovereign' };
const rarityNames = { common: 'Mortal Grade', uncommon: 'Yellow Grade', rare: 'Mystic Grade', epic: 'Earth Grade', legendary: 'Heaven Grade' };
const categoryNames = {
  grain: 'Spirit Grain', tea: 'Spirit Tea', silk: 'Spirit Silk', salt: 'Spirit Salt', herb: 'Spirit Herb',
  armor: 'Armor', mount: 'Spirit Mount', incense: 'Spirit Incense', gem: 'Jade & Gems', pill: 'Pills',
  ore: 'Spirit Ore', weapon: 'Artifacts', talisman: 'Talismans', scripture: 'Dao Scriptures', relic: 'Relics',
  ring: 'Storage Ring', belt: 'Storage Belt', beastpart: 'Beast Parts', dish: 'Spirit Dish',
  treasure: 'Curiosities', wine: 'Spirit Wine', curio: 'Oddities',
};
const guildNames = {
  alchemist_guild: ['Pill Cauldron Guild', 'Alchemist'], forger_guild: ['Divine Armament Guild', 'Forging & Talismans'],
  gatherer_guild: ['Hundred Herbs Guild', 'Herbalist & Miner'], formation_guild: ['Heavenly Formation League', 'Formations & Curios'],
};
const daoTitles = {
  sword: 'Walk the Dao by Sword', alchemy: 'Prove the Dao by Alchemy', merchant: 'Prosper by Commerce',
  formation: 'Mystic Formations', forging: 'Prove the Dao by Forging', talisman: 'One Talisman Subdues All',
  beast: 'Myriad Beasts & Herbs', body: 'Prove the Dao by Might',
};

export const CATALOG = {
  items: keyed(ITEMS, 'code', (x) => ({ name: words(x.code), category: x.category })),
  recipes: keyed(RECIPES, 'code', (x) => ({ name: words(x.code) })),
  realms: keyed(CULTIVATION_TIERS, 'tier', (x) => ({ name: realmNames[x.tier] || words(x.code || x.nameVi) })),
  elements: Object.fromEntries(Object.entries(ELEMENT_LABELS.en).map(([code, name]) => [code, { name }])),
  slots: keyed(EQUIP_SLOTS, 'key', (x) => ({ name: words(x.key) })),
  legendTiers: keyed(LEGEND_TIERS, 'code', (x) => ({ name: tiers[x.code] || words(x.code) })),
  qualityTiers: keyed(Object.values(QUALITY_TIERS), 'code', (x) => ({ name: qualities[x.code] || words(x.code) })),
  guilds: keyed(GUILDS, 'code', (x) => ({ name: guildNames[x.code]?.[0] || words(x.code), role: guildNames[x.code]?.[1] || words(x.code) })),
  daoPaths: keyed(DAO_PATHS, 'code', (x) => ({ name: `${words(x.code)} Cultivator`, title: daoTitles[x.code] || words(x.code) })),
  factions: keyed(FACTIONS, 'id', (x) => ({ name: factionNames[x.id] || words(x.code || x.nameVi || x.id) })),
  cities: keyed(CITIES, 'id', (x) => ({ name: words(x.code), region: regionNames[x.regionVi] || x.regionVi || '' })),
  continents: keyed(CONTINENTS, 'code', (x) => ({ name: continentNames[x.code] || words(x.code) })),
  mysticRealms: keyed(MYSTIC_REALMS, 'code', (x) => ({ name: words(x.code) })),
  wonders: keyed(WONDERS, 'code', (x) => ({ name: words(x.code) })),
  reputations: keyed(REPUTATION_TIERS, 'tier', (x) => ({ name: repNames[x.tier] || words(x.titleVi) })),
  rarities: Object.fromEntries(Object.entries(RARITY_VI).map(([code]) => [code, { name: rarityNames[code] || words(code) }])),
  categories: Object.fromEntries(Object.entries(CATEGORY_VI).map(([code]) => [code, { name: categoryNames[code] || words(code) }])),
  seasons: { spring: { name: 'Spring' }, summer: { name: 'Summer' }, autumn: { name: 'Autumn' }, winter: { name: 'Winter' } },
  subStages: { early: { name: 'Early' }, mid: { name: 'Mid' }, late: { name: 'Late' }, peak: { name: 'Peak' } },
};
