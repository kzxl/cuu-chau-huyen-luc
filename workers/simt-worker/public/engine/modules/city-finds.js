/** What a city can give: goods that are always there, and chances that come and go. Static data only, so the browser can build it for any city on the map. */
import { MYSTIC_REALMS, findCity } from '../core/world-data.js';
import { WILD_LAIRS, biomeOfCity, familiesForBiome } from './bestiary-data.js';
import { AUCTION_CITIES, CATEGORY_VI, ITEMS, RARITY_VI, findItem, isSoldAt } from './economy-data.js';

const RARITIES = Object.keys(RARITY_VI);
const REALM_TIER_VI = ['Phàm Nhân', 'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Hóa Thần'];

/** Items as one line per category: its lowest and highest grade, and every name behind it. */
function byCategory(items) {
  const groups = new Map();
  for (const item of new Set(items)) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
  }
  return [...groups].map(([category, list]) => {
    list.sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || a.nameVi.localeCompare(b.nameVi, 'vi'));
    return {
      labelVi: CATEGORY_VI[category] ?? category,
      low: list.at(-1).rarity,
      high: list[0].rarity,
      items: list.map((item) => ({ nameVi: item.nameVi, rarity: item.rarity })),
    };
  }).sort((a, b) => RARITIES.indexOf(b.high) - RARITIES.indexOf(a.high) || a.labelVi.localeCompare(b.labelVi, 'vi'));
}

const itemsOf = (ids) => ids.map(findItem).filter(Boolean);

/** `discoveredLairIds` keeps a lair the player has not found from being named here. */
export function cityFinds(cityId, { discoveredLairIds = [] } = {}) {
  const city = findCity(Number(cityId));
  const biome = biomeOfCity(city);
  const families = familiesForBiome(biome.code);
  const isLocal = (item) => item.originCityIds.includes(city.id);
  const onSale = ITEMS.filter((item) => isSoldAt(item, city.id));

  const steady = [
    { titleVi: 'Sản vật của đất này', noteVi: 'Mua ở đây rẻ hơn nơi khác khoảng 12%. Địa phẩm và Thiên phẩm chỉ bán ở sản địa.', groups: byCategory(onSale.filter(isLocal)) },
    { titleVi: `Ngoài thành: ${biome.nameVi}`, noteVi: `Nhặt được khi ra ngoài thành, hoặc lấy từ ${families.map((f) => f.minion.nameVi).join(', ')}.`, groups: byCategory(itemsOf([...biome.nodeDropIds, ...biome.primaryDropIds, ...families.flatMap((f) => f.dropIds)])) },
    { titleVi: 'Phường thị', noteVi: 'Hàng thường, thành nào cũng có.', groups: byCategory(onSale.filter((item) => !isLocal(item))) },
  ].filter((part) => part.groups.length > 0);

  const chances = [];
  if (AUCTION_CITIES.includes(city.id)) {
    chances.push({ titleVi: 'Hội Đấu Giá Cửu Châu', noteVi: 'Luân phiên ghé thành này, mỗi kỳ 10 ngày với 3 kiện bảo vật độc bản.', groups: [] });
  }
  for (const lair of WILD_LAIRS.filter((l) => Number(l.anchorCityId) === city.id)) {
    chances.push(discoveredLairIds.includes(lair.id)
      ? { titleVi: `Hang ổ: ${lair.nameVi}`, noteVi: `${lair.bossNameVi} trấn giữ.`, groups: byCategory(itemsOf(lair.dropIds)) }
      : { titleVi: 'Một hang ổ chưa ai tìm ra', noteVi: 'Người đi rừng nghe tiếng gầm lạ gần đây. Ra ngoài thành thì may ra tìm thấy.', groups: [] });
  }
  for (const realm of MYSTIC_REALMS.filter((r) => Number(r.anchorCitadelId) === city.id)) {
    chances.push({ titleVi: `Huyền cảnh: ${realm.nameVi}`, noteVi: `${realm.specialtyVi}. Cần cảnh giới ${REALM_TIER_VI[realm.minRealmTier]}.`, groups: [] });
  }
  chances.push({ titleVi: 'Yêu vương trong vùng', noteVi: `${families.map((f) => f.boss.nameVi).join(', ')}. Đi sâu ngoài thành mới chạm mặt.`, groups: [] });

  return { nameVi: city.nameVi, steady, chances };
}
