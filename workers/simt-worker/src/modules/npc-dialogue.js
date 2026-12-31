/** Pure ES2022 deterministic virtual NPC dialogue engine (no external API, no rngState mutation). */
import { formatDateShort, getSeason, getSolarTerm } from '../core/clock.js';
import { SimError, ensureCultivationState, ensureWorldSimState } from '../core/state.js';
import { CITIES, CULTIVATION_TIERS, FACTIONS, citiesNear, findCity, findFaction } from '../core/world-data.js';
import { findDaoPath, findHero, getNpcPersona, getNpcRelations, getReputationTitle } from './character-data.js';
import { findLocalNpc, localCityOf, playerPortrait, portraitForHero } from './local-npcs.js';
import { getNpcDynamicState } from './world-sim.js';

const MAX_CHAT_NPCS = 12;
const MAX_CHAT_MESSAGES = 12;
const VALID_TOPICS = ['city', 'dao', 'rumor', 'personal', 'banter'];

const TOPIC_LABELS = {
  city: 'Chuyện bổn thành',
  dao: 'Luận đạo tu hành',
  rumor: 'Nghe ngóng tin tức',
  personal: 'Chuyện riêng tư',
  banter: 'Tán gẫu vui',
};

function int(value, fallback = 0) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

function clampAffinity(value) {
  return Math.max(0, Math.min(100, int(value, 0)));
}

function hash32(text) {
  const s = String(text ?? '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick(list, seed) {
  if (!Array.isArray(list) || list.length === 0) return '';
  return list[(seed >>> 0) % list.length];
}

function seedOf(state, npcId, affinity, salt) {
  const campaignSeed = state?.meta?.seed ?? 1;
  const day = state?.clock?.dayIndex ?? 0;
  return hash32(`${campaignSeed}:${day}:${npcId}:${affinity}:${salt}`);
}

function affinityTier(affinity) {
  if (affinity >= 60) return 'close';
  if (affinity >= 40) return 'warm';
  if (affinity >= 15) return 'known';
  return 'stranger';
}

function affinityLabel(affinity) {
  if (affinity >= 60) return 'Tri kỷ';
  if (affinity >= 40) return 'Thân thiết';
  if (affinity > 0) return 'Quen biết';
  return 'Lạ mặt';
}

function ensureSocial(state) {
  if (!state.social) {
    state.social = { affinity: {}, retainers: [], learnedSkills: [], lastChatDay: {}, favors: {} };
  }
  if (!state.social.affinity) state.social.affinity = {};
  if (!state.social.chatLogs || typeof state.social.chatLogs !== 'object') {
    state.social.chatLogs = {};
  }
  return state.social;
}

function affinityOf(state, npcId) {
  const bag = state.social?.affinity ?? {};
  return clampAffinity(bag[npcId] ?? bag[String(npcId)] ?? 0);
}

function resolveNpc(npcId) {
  const id = int(npcId, 0);
  const hero = findHero(id);
  if (hero) return { kind: 'hero', npc: hero, id: hero.id };
  const local = findLocalNpc(id);
  if (local) return { kind: 'local', npc: local, id: local.id };
  return null;
}

function gatherContext(state, resolved, affinity) {
  const sim = ensureWorldSimState(state);
  const cult = ensureCultivationState(state);
  const day = state.clock?.dayIndex ?? 0;
  const cityId = int(state.player?.currentCityId, 1);
  const city = findCity(cityId) ?? CITIES[0];
  const npcCityId = resolved.kind === 'hero'
    ? int(sim.npcLocations?.[resolved.id] ?? sim.npcLocations?.[String(resolved.id)] ?? resolved.npc.cityId, city.id)
    : localCityOf(state, resolved.npc);
  const npcCity = findCity(npcCityId) ?? city;
  const sameCity = npcCity.id === city.id;
  const season = getSeason(state.clock?.month ?? 1);
  const solarTerm = getSolarTerm(state.clock);
  const tier = CULTIVATION_TIERS.find((t) => t.tier === (cult.realmTier ?? 0)) ?? CULTIVATION_TIERS[0];
  const daoPath = cult.daoPath ? findDaoPath(cult.daoPath) : null;
  const rep = getReputationTitle(state.player?.fame ?? 0);
  const playerName = state.player?.name || 'Lữ Khách';
  const honorific = state.player?.honorificVi || (state.player?.gender === 'female' ? 'Tiên Tử' : 'Đạo Hữu');
  const fatigue = int(state.player?.fatigue, 0);

  const rawMark = state.cityMarks?.[city.id]?.noteVi ?? state.cityMarks?.[String(city.id)]?.noteVi;
  const cityMarkNote = typeof rawMark === 'string' && rawMark.trim() ? rawMark.trim() : '';

  const wars = Array.isArray(sim.wars) ? sim.wars : [];
  const activeWar = wars.find((w) => int(w?.targetCityId, 0) === city.id) ?? null;

  const shock = state.cityMarketShocks?.[city.id] ?? state.cityMarketShocks?.[String(city.id)] ?? null;
  const activeShock = shock && int(shock.expiresDay, -1) >= day ? shock : null;

  const nearbyIds = new Set([city.id, ...citiesNear(city.id).map((c) => c.id)]);
  const gates = Array.isArray(sim.gates) ? sim.gates : [];
  const nearbyGate = gates.find((g) => nearbyIds.has(int(g?.anchorCityId, 0))) ?? null;

  const feed = Array.isArray(sim.worldFeed) ? sim.worldFeed : [];
  const latestFeed = feed.length > 0 ? feed[feed.length - 1] : null;

  const faction = findFaction(resolved.npc.factionId) ?? FACTIONS[0];
  const isHero = resolved.kind === 'hero';
  const persona = isHero ? getNpcPersona(resolved.id) : null;
  const dyn = isHero ? getNpcDynamicState(state, resolved.id) : null;
  const isNemesis = Boolean(isHero && (dyn?.isNemesis || int(dyn?.grudge, 0) >= 50));
  const isSpouse = Boolean(isHero && int(sim.lineage?.spouseNpcId, 0) === resolved.id);
  const isRetainer = Boolean(isHero && (state.social?.retainers || []).some((r) => int(r?.npcId, 0) === resolved.id));
  const rel = isHero ? getNpcRelations(resolved.id) : { allyIds: [], rivalIds: [] };
  const allyNames = rel.allyIds.map((id) => findHero(id)?.nameVi).filter(Boolean);
  const rivalNames = rel.rivalIds.map((id) => findHero(id)?.nameVi).filter(Boolean);
  const memories = Array.isArray(dyn?.memories) ? dyn.memories : [];
  const latestMemory = memories.length > 0 ? memories[memories.length - 1] : null;

  let tone = 'warm';
  if (isNemesis) tone = 'hostile';
  else if (isSpouse || affinity >= 60) tone = 'close';
  else if (isRetainer || affinity >= 40) tone = 'warm';
  else if (affinity >= 15) tone = 'neutral';
  else tone = 'cool';

  return {
    day,
    dateShort: formatDateShort(state.clock),
    city,
    npcCity,
    placeKind: resolved.npc.placeKind ?? null,
    sameCity,
    season,
    solarTerm,
    tierName: tier?.nameVi || 'Phàm Nhân',
    daoPath,
    repTitle: rep?.titleVi || 'Vô Danh Tán Tu',
    playerName,
    honorific,
    fatigue,
    cityMarkNote,
    activeWar,
    activeShock,
    nearbyGate,
    latestFeed,
    factionName: faction?.nameVi || 'Tán tu',
    persona,
    dyn,
    isNemesis,
    isSpouse,
    isRetainer,
    allyNames,
    rivalNames,
    latestMemory,
    tone,
  };
}

const HERO_PERSONA_VOICE = {
  righteous: {
    scene: (c) => `${c.npcCity.nameVi}, chén trà thanh đạm dưới hiên gỗ.`,
    greet: {
      stranger: (n, h) => `Chào ${h}. Nghe danh ${h} hành tẩu giang hồ đã lâu, hôm nay hữu duyên gặp mặt.`,
      known: (n, h) => `${h} lại đến rồi sao? Ngồi xuống uống chén trà, nói chuyện nghĩa hiệp một phen.`,
      warm: (n, h) => `Thấy ${h} bình an, lòng ta nhẹ hẳn. Mời ngồi, hôm nay đừng khách sáo.`,
      close: (n, h) => `Hảo hữu đến thăm! Đời tu hành gặp được người cùng đạo tâm như ${h}, đáng mừng lắm.`,
    },
    gesture: ['chắp tay ngay ngắn', 'mỉm cười ôn hòa', 'đặt chén trà xuống bàn'],
    close: {
      stranger: (h) => `Giữ vững bản tâm nhé, ${h}. Đường còn dài, mong sớm tái ngộ.`,
      known: (h) => `Có việc bất bình quanh đây, ${h} cứ nhắn một tiếng.`,
      warm: (h) => `Hữu duyên tương phùng, bảo trọng trên đường tu đạo nhé ${h}.`,
      close: (h) => `Dù giông bão nổi lên khắp Cửu Châu, lưng ${h} vẫn có ta chống đỡ.`,
    },
  },
  proud: {
    scene: (c) => `Trên lầu cao ${c.npcCity.nameVi}, gió lạnh cuốn theo kiếm ý.`,
    greet: {
      stranger: (n, h) => `${h} muốn đàm đạo? Tốt thôi, nhưng lời sáo rỗng thì miễn.`,
      known: (n, h) => `Ồ, ${h} tiến cảnh không tệ. Đáng để ta bỏ chút thời gian.`,
      warm: (n, h) => `Trong đám tán tu quanh đây, hiếm có ai khiến ta chịu ngồi xuống nói chuyện như ${h}.`,
      close: (n, h) => `Chỉ có ${h} mới đủ tư cách ngồi đối diện ta uống chén rượu này.`,
    },
    gesture: ['khoanh tay ngước nhìn', 'khẽ nhướng mày', 'vuốt nhẹ chuôi binh khí'],
    close: {
      stranger: (h) => `Cố mà tu luyện cho tốt. Lần sau gặp, đừng để ta thất vọng.`,
      known: (h) => `Đi đi. Ta chờ xem ${h} còn có thể bước xa đến đâu.`,
      warm: (h) => `Khi nào đủ mạnh, quay lại luận cao thấp với ta một trận thật sảng khoái.`,
      close: (h) => `Đỉnh cao tịch mịch lắm, ${h} chớ có tụt lại phía sau ta.`,
    },
  },
  pragmatic: {
    scene: (c) => `Gian trà kín đáo cạnh phường thị ${c.npcCity.nameVi}.`,
    greet: {
      stranger: (n, h) => `Hữu duyên, ${h}. Ta chỉ thích nói chuyện rõ ràng, đôi bên cùng có lợi.`,
      known: (n, h) => `Gặp lại rồi, ${h}. Ngươi tìm ta hẳn là muốn hỏi tin hay bàn chuyện làm ăn?`,
      warm: (n, h) => `Với người biết điều như ${h}, cửa ta lúc nào cũng mở sẵn một nửa.`,
      close: (n, h) => `Bạn cũ tới rồi! Chén trà này miễn phí, tin tức hôm nay ta cũng không giấu ${h}.`,
    },
    gesture: ['gõ nhẹ ngón tay lên bàn', 'mỉm cười tính toán', 'rót hai chén trà vừa đầy'],
    close: {
      stranger: (h) => `Chuyện hôm nay đến đây thôi. Lần sau có mối hay thì tìm ta.`,
      known: (h) => `Giữ chặt túi linh thạch và thông tin trong tay, ${h}.`,
      warm: (h) => `Hợp tác với ${h} luôn thuận mắt. Hẹn ngày tái hội.`,
      close: (h) => `Đường tiền tài hay đường tu đạo, có ${h} đồng hành đều dễ đi hơn một nửa.`,
    },
  },
  martial: {
    scene: (c) => `Sân tập đá xanh ở ${c.npcCity.nameVi}, sát khí còn vương.`,
    greet: {
      stranger: (n, h) => `Bước chân của ${h} vững đấy! Tới nói chuyện hay tới thử chiêu?`,
      known: (n, h) => `Haha, ${h}! Hôm nay khí huyết xem ra sung mãn hơn lần trước.`,
      warm: (n, h) => `Ngồi xuống nghỉ tay đã, ${h}! Ta vừa ngộ ra vài đường quyền, muốn kể ngươi nghe.`,
      close: (n, h) => `Tốt lắm, ${h} đến đúng lúc! Rượu đã rót, hôm nay chỉ bàn võ đạo và đại trượng phu!`,
    },
    gesture: ['vỗ mạnh lên vai', 'cười sảng khoái', 'nắm hờ quyền thủ'],
    close: {
      stranger: (h) => `Luyện thân cho cứng vào! Có ngày ta sẽ rủ ${h} tỷ thí thật sự.`,
      known: (h) => `Hẹn gặp lại nơi lôi đài hoặc bí cảnh nhé, ${h}!`,
      warm: (h) => `Bảo trọng gân cốt. Khi nào thấy ngứa tay, cứ tìm ta!`,
      close: (h) => `Cả đời khó gặp một chiến hữu hợp ý như ${h}. Hôm nào ta khao một vò liệt tửu!`,
    },
  },
  scheming: {
    scene: (c) => `Góc tối sau rèm trúc tại ${c.npcCity.nameVi}, khói trầm bảng lảng.`,
    greet: {
      stranger: (n, h) => `${h} đến gặp ta... không biết là tình cờ hay có người chỉ đường?`,
      known: (n, h) => `Thú vị đấy, ${h}. Hôm nay ngươi lại định dò hỏi chuyện gì?`,
      warm: (n, h) => `Người thông minh như ${h} nói chuyện thật đỡ tốn nước bọt. Mời ngồi.`,
      close: (h, x) => `Trên bàn cờ Cửu Châu, ít khi ta nói lời thật lòng — trừ khi ngồi cùng ${x || h}.`,
    },
    gesture: ['khép nhẹ quạt xếp', 'ánh mắt lóe tia dò xét', 'cười như không cười'],
    close: {
      stranger: (h) => `Cẩn thận người bên cạnh hơn là kẻ trước mặt, ${h}.`,
      known: (h) => `Ta sẽ nhớ cuộc trò chuyện hôm nay. Bảo trọng nhé.`,
      warm: (h) => `Nước cờ đã đặt rồi thì khó rút lại. Mong ${h} luôn đi trước thiên hạ một bước.`,
      close: (h) => `Nếu có ngày thiên hạ đại loạn, ta vẫn giữ cho ${h} một đường lui.`,
    },
  },
};

/** A keeper talks inside their own place, whatever their role's usual spot is. */
const KEEPER_SCENES = {
  clinic: (c) => `Trong y quán ở ${c.npcCity.nameVi}, mùi thuốc sắc phảng phất.`,
  shop: (c) => `Trong tiệm hàng ở ${c.npcCity.nameVi}, hàng hóa xếp cao quanh quầy gỗ.`,
};

const LOCAL_ROLE_VOICE = {
  governor: {
    scene: (c) => `Trong phòng nghị sự ở ${c.npcCity.nameVi}, sổ sách chất đầy án gỗ.`,
    greet: {
      stranger: (h) => `Khách phương xa phải không? Ngồi đi ${h}, đất này trọng người có lễ.`,
      known: (h) => `${h} đấy ư. Mấy hôm nay ta có nghe người ta nhắc tới tên ngươi.`,
      warm: (h) => `Đang bận sổ sách, nhưng ${h} tới thì ta gác bút được.`,
      close: (h) => `Cứ vào thẳng, không cần báo. Trong vùng này, ${h} không phải người ngoài.`,
    },
    gesture: ['gấp cuốn sổ trên án', 'phẩy tay cho người hầu lui ra', 'nhìn ra phía cổng thành'],
    topicDao: (c) => `Giữ một vùng đất cũng như giữ đan điền: chỗ nào rò rỉ thì vá trước, đừng mải xây cao. ${c.honorific} nghĩ có phải không?`,
    close: (h) => `Trong đất của ta, có ai làm khó ${h} thì cứ tới đây nói một tiếng.`,
  },
  innkeeper: {
    scene: (c) => `Bên quầy khách điếm ở ${c.npcCity.nameVi}, bếp lửa nổ lách tách.`,
    greet: {
      stranger: (h) => `Mời ${h} vào sưởi. Phòng còn, trà nóng cũng còn.`,
      known: (h) => `${h} lại ghé đấy à? Bàn cạnh bếp ta vẫn để trống.`,
      warm: (h) => `Thấy bóng ${h} ngoài cửa là ta đã châm thêm nước. Ngồi đi, đường xa lắm không?`,
      close: (h) => `Về tới nơi rồi, ${h}! Chỗ này coi như nhà, đừng khách sáo với ta.`,
    },
    gesture: ['lau vội mặt quầy', 'rót đầy chén trà', 'treo lại chùm chìa khóa phòng'],
    topicDao: (c) => `Ta giữ quán chứ không giữ đạo. Chỉ thấy người ngủ đủ giấc thì sáng ra bước chân vững hơn, ${c.honorific} thử nghiệm xem.`,
    close: (h) => `Đi đường cẩn thận. Mỏi chân thì quay lại, đèn cửa quán thắp suốt đêm chờ ${h}.`,
  },
  scholar: {
    scene: (c) => `Quán trà gần thư viện ở ${c.npcCity.nameVi}, mùi mực tàu thoang thoảng.`,
    greet: {
      stranger: (h) => `Kính chào ${h}. Ngồi lại nghe đôi câu chuyện xưa của bổn thành nhé?`,
      known: (h) => `Ồ, ${h} lại ghé qua. Ta vừa chép xong vài dòng địa chí mới đây.`,
      warm: (h) => `Gặp được ${h} thật hợp cảnh! Chén trà nhạt mà chuyện sâu mới quý.`,
      close: (h) => `Tri âm tới rồi! Hôm nay ta để dành ấm trà ngon nhất đợi ${h}.`,
    },
    gesture: ['khép quyển sách mỏng', 'chỉnh lại tay áo', 'mỉm cười nhã nhặn'],
    topicDao: (c) => `Ta không có thần thông dời non lấp bể, nhưng đọc kinh xưa thấy câu: "Tâm định thì khí tự thông". ${c.daoPath ? `Đường ${c.daoPath.nameVi} của ${c.honorific} hẳn cũng quý chữ tĩnh.` : ''}`.trim(),
    close: (h) => `Sách còn dở trang, mong ngày mai lại nghe ${h} kể chuyện phương xa.`,
  },
  merchant: {
    scene: (c) => `Trước sạp hàng tấp nập tại phường thị ${c.npcCity.nameVi}.`,
    greet: {
      stranger: (h) => `Mời vào, mời vào ${h}! Không mua không sao, trò chuyện lấy hên cũng quý.`,
      known: (h) => `Khách quen quay lại! Ngồi xuống uống ngụm nước mát, ta kể chuyện giá cả cho nghe.`,
      warm: (h) => `Gặp ${h} là thấy phát tài! Hôm nay ${h} muốn nghe tin gì nào?`,
      close: (h) => `Ân nhân của sạp ta đây rồi! Có tin gì lợi đường buôn ta nói hết cho ${h}.`,
    },
    gesture: ['gảy nhẹ bàn tính', 'nhanh nhẹn kéo ghế', 'cười hiền hậu'],
    topicDao: (c) => `Người tu tiên luyện linh khí, dân buôn bọn ta luyện "lòng người". Có chữ tín mới đi xa được như ${c.honorific}.`,
    close: (h) => `Chúc ${h} đi đường bình an, buôn may bán đắt!`,
  },
  sword: {
    scene: (c) => `Gốc cổ thụ đầu phố ${c.npcCity.nameVi}, bóng râm mát rượi.`,
    greet: {
      stranger: (h) => `${h} bước đi rất gọn. Ta ít nói, nhưng tán gẫu vài câu thì được.`,
      known: (h) => `Lại là ${h}. Hôm nay gió lớn, đi đường nhớ giữ vững kiếm tâm.`,
      warm: (h) => `Ngồi đi ${h}. Gặp người có cùng khí chất trên phố này không nhiều.`,
      close: (h) => `Bằng hữu! Ta vừa lau kiếm xong, đang định tìm ${h} uống một chén.`,
    },
    gesture: ['đặt thanh kiếm bọc vải sang bên', 'gật đầu ngắn gọn', 'nhìn dọc con phố'],
    topicDao: () => `Kiếm không cần hoa mỹ, chỉ cần xuất ra đúng lúc. Đạo của mỗi người vốn cũng gọn gàng như vậy.`,
    close: (h) => `Hẹn tái ngộ, ${h}. Đừng quên mài sắc ý chí mỗi ngày.`,
  },
  elder: {
    scene: (c) => `Hiên nhà cổ yên ả bên trong ${c.npcCity.nameVi}.`,
    greet: {
      stranger: (h) => `Tuổi trẻ chân nhanh mắt sáng. Lại đây ngồi với lão một lát đi ${h}.`,
      known: (h) => `Cháu lại ghé thăm lão à? Uống bát nước chè xanh cho ấm bụng.`,
      warm: (h) => `Mỗi lần thấy ${h}, lão lại nhớ tới thời trẻ rong ruổi Cửu Châu.`,
      close: (h) => `Thật quý hóa quá, ${h} vẫn còn nhớ tới ông lão/bà lão này giữa phố thị đông đúc.`,
    },
    gesture: ['vuốt râu chậm rãi', 'gật gù hiền từ', 'đỡ chén nước ấm bằng hai tay'],
    topicDao: () => `Cả đời lão thấy nhiều kẻ tranh nhanh một bước mà hụt cả trăm năm. Chậm mà chắc mới là phúc lớn.`,
    close: (h) => `Đi chậm thôi con trẻ, giữ gìn sức khỏe kẻo mệt mỏi ám thân.`,
  },
  youth: {
    scene: (c) => `Bậc đá cạnh quán mì nóng giữa chợ ${c.npcCity.nameVi}.`,
    greet: {
      stranger: (h) => `Chào ${h}! Trông ${h} khí thế quá, vừa từ ngoài thành về à?`,
      known: (h) => `A, ${h}! Hôm nay có chuyện gì vui ngoài đường kể ta nghe với!`,
      warm: (h) => `Ta đang chán thì ${h} tới ngay! Mau ngồi xuống tán dóc chút nào.`,
      close: (h) => `Huynh/tỷ thân nhất của ta đây rồi! Có chuyện lớn nhỏ gì ta cũng kể ${h} nghe trước tiên.`,
    },
    gesture: ['vẫy tay nhiệt tình', 'cười rạng rỡ', 'nghiêng đầu tò mò'],
    topicDao: () => `Ta chỉ mong một ngày đủ linh thạch mua công pháp tử tế, đỡ phải tập chay ngoài sân nữa.`,
    close: (h) => `Mai rảnh lại ghé nha ${h}, ta còn khối chuyện thú vị muốn hỏi!`,
  },
  healer: {
    scene: (c) => `Sân phơi dược thảo thơm nồng tại ${c.npcCity.nameVi}.`,
    greet: {
      stranger: (h) => `Chào ${h}. Sắc mặt ${h} trông cũng khá, ngồi xuống nghỉ một nhịp đi.`,
      known: (h) => `Lại gặp ${h}. Hôm nay không bị thương hay trúng độc gì chứ?`,
      warm: (h) => `Ta vừa hãm ít trà thanh tâm, ${h} uống đi cho nhẹ bớt mệt mỏi.`,
      close: (h) => `Người nhà cả rồi, ${h} đừng ngại. Thấy khó ở cứ ghé y quán ta ngay.`,
    },
    gesture: ['lau tay vào tạp dề vải', 'chỉ về phía ghế gỗ', 'dịu dàng quan sát sắc mặt'],
    topicDao: (c) => `Tu hành gấp gáp mà ${c.fatigue >= 40 ? 'đang mệt mỏi thế kia' : 'để lao lực'} thì kinh mạch khó bền. Nghỉ đúng lúc cũng là tu.`,
    close: (h) => `Nhớ điều tức đúng giờ nhé ${h}. Bình an mới đi được đường xa.`,
  },
  guard: {
    scene: (c) => `Cạnh cổng thành ${c.npcCity.nameVi}, cờ hiệu phấp phới.`,
    greet: {
      stranger: (h) => `Chào ${h}. Thành hôm nay yên ổn, có rảnh thì đứng chuyện trò chút cho đỡ buồn.`,
      known: (h) => `${h} đấy à? Dạo này ra vào cổng thành đều thuận lợi chứ?`,
      warm: (h) => `Người quen rồi! Đứng đây canh gác cả ngày, may có ${h} ghé nói chuyện.`,
      close: (h) => `Có ${h} ở đây ta yên tâm hơn hẳn. Đêm nay gió lạnh, nhớ khoác thêm áo.`,
    },
    gesture: ['đứng thẳng lưng chào', 'siết nhẹ bao đao', 'liếc nhìn quanh cổng rồi mỉm cười'],
    topicDao: () => `Đao pháp trận địa khác công pháp tiên gia, nhưng đều chung một chữ: vững chân mới ra chiêu được.`,
    close: (h) => `Có chuyện gì bất thường quanh cổng, nhớ báo ta một tiếng nhé ${h}.`,
  },
  monk: {
    scene: (c) => `Dưới mái chùa cổ thanh vắng tại ${c.npcCity.nameVi}.`,
    greet: {
      stranger: (h) => `A di đà phật, chào ${h}. Gặp nhau giữa biển người cũng là một phần duyên.`,
      known: (h) => `Thiện duyên lại nối, ${h}. Mời ngồi nghe gió thổi qua chuông đồng.`,
      warm: (h) => `Tâm ${h} dạo này tĩnh tại hơn trước nhiều rồi. Đáng mừng lắm.`,
      close: (h) => `Cố nhân tới thăm, chuông sớm hôm nay cũng ngân thanh hơn thường lệ.`,
    },
    gesture: ['chắp tay trước ngực', 'mỉm cười an nhiên', 'lần chậm chuỗi hạt gỗ'],
    topicDao: () => `Mọi phiền não trên đời đều như mây qua đỉnh núi. Buông bớt chấp niệm, đường trước mắt tự sáng.`,
    close: (h) => `Nguyện ${h} tâm an bước vững, vạn dặm không vương bụi trần.`,
  },
  beast: {
    scene: (c) => `Bên rào gỗ thơm mùi cỏ linh gần ${c.npcCity.nameVi}.`,
    greet: {
      stranger: (h) => `Chào ${h}. Đứng nhẹ bước thôi, lũ linh thú nhỏ mới chịu quen hơi người lạ.`,
      known: (h) => `Ồ, ${h}! Chúng nó nhớ mùi của ${h} rồi kìa, không còn gầm gừ nữa.`,
      warm: (h) => `Ngồi gần đây đi ${h}, con thú con kia rất thích nghe giọng trầm của người hiền.`,
      close: (h) => `Hiếm ai được cả bầy quấn quýt như ${h} lắm đấy! Hôm nay ta kể chuyện rừng sâu cho nghe.`,
    },
    gesture: ['vỗ nhẹ lưng linh thú', 'nheo mắt cười hiền', 'ngồi xổm bên bờ rào'],
    topicDao: () => `Loài thú cảm linh khí nhanh hơn người nhiều. Chúng sợ sát ý, quý chân tâm — tu hành cũng vậy thôi.`,
    close: (h) => `Khi nào đi rừng gặp thú hoang, đừng vội rút binh khí, cứ giữ nhịp thở đều trước đã.`,
  },
};

const HERO_BANTER = {
  righteous: [
    [
      'Nghe nói đại hiệp như ngươi không bao giờ uống rượu thiếu tiền?',
      'Tiền rượu thì trả đủ, chỉ có món nợ ân tình là khó trả... mà thôi, hôm nay ngươi khao nhé?',
      'cười gượng rồi xoa gáy',
    ],
    [
      'Hành hiệp trượng nghĩa suốt ngày, có khi nào thấy mỏi chân không?',
      'Mỏi thì không mỏi, chỉ sợ cứu xong người ta, quay lại thấy đôi giày vải bị chó gặm mất.',
      'thở dài nhưng vẫn bật cười',
    ],
    [
      'Bí quyết giữ đạo tâm vững như núi của ngươi là gì?',
      'Mỗi khi định nổi giận, ta tự nhẩm: đánh thắng thì tốn sức, đánh thua thì mất mặt, nên thôi uống trà cho lành.',
      'nâng chén trà cười hiền',
    ],
  ],
  proud: [
    [
      'Đứng trên đỉnh cao mãi thế, có bị gió thổi khô cả mũi không?',
      'Hừ, gió trên đó trong lành lắm — dù thỉnh thoảng có thổi bay mất cái mũ ngọc ta mới sắm.',
      'ho khẽ quay mặt đi',
    ],
    [
      'Ngươi soi gương buổi sáng có tự khen mình khí phách không?',
      'Không cần khen. Gương vỡ hai cái rồi, ta đang tìm thợ rèn gương chịu nổi kiếm ý.',
      'nhướng mày đầy tự hào',
    ],
    [
      'Nếu lỡ trượt chân giữa sân đông người thì sao?',
      'Thì ta giả vờ đang thi triển bộ pháp thượng cổ. Miễn mặt đủ lạnh, thiên hạ đều tưởng là tuyệt kỹ.',
      'chỉnh lại tay áo cực kỳ nghiêm túc',
    ],
  ],
  pragmatic: [
    [
      'Bí quyết giàu có nhất của ngươi trong Cửu Châu là gì?',
      'Mua thứ người ta chê lúc trời mưa, bán lúc người ta cần lúc trời nắng... và đừng cho tán tu vay nợ bằng lời hứa đột phá.',
      'cười khẩy gảy nhẹ bàn tính',
    ],
    [
      'Có khi nào ngươi thấy linh thạch nhiều quá rồi chán không?',
      'Chưa bao giờ. Chừng nào ngươi chán thì cứ chuyển sang túi ta, ta tình nguyện gánh nỗi khổ này giúp.',
      'xòe tay cười tươi rói',
    ],
    [
      'Mời ngươi đi uống rượu nhé, nhưng chia đôi tiền được không?',
      'Được thôi, ta uống phần rượu ngon, ngươi trả phần đĩa lạc rang... đùa đấy, hôm nay ta mời ấm trà loãng.',
      'nháy mắt đầy tính toán',
    ],
  ],
  martial: [
    [
      'Ngươi luyện quyền cả ngày, có khi nào đánh nhầm cái bàn không?',
      'Cái bàn số ba rồi đấy. Chủ quán bảo lần sau tới uống rượu thì chịu khó ngồi bệt dưới đất.',
      'gãi đầu cười ha hả',
    ],
    [
      'Ngươi dùng đại chiêu để chẻ củi bao giờ chưa?',
      'Thử rồi. Củi thì không còn, bếp bay mất một nửa, và cả nhà phải ăn cơm sống ba ngày.',
      'bật cười sảng khoái',
    ],
    [
      'Nếu đối thủ vừa vào trận đã bỏ chạy thì sao?',
      'Ta đuổi theo cho bằng kịp để khuyên họ quay lại... ai dè chạy nhanh quá, lại thành luyện thân pháp miễn phí!',
      'vỗ đùi cười vang',
    ],
  ],
  scheming: [
    [
      'Ngươi ngồi sau rèm trúc thế này không thấy tối à?',
      'Tối mới đỡ lộ vẻ ngơ ngác khi ta chưa nghĩ ra nước cờ tiếp theo.',
      'khép quạt che nụ cười',
    ],
    [
      'Chắc cả đời ngươi chưa bao giờ bị ai lừa đâu nhỉ?',
      'Có chứ. Lão bán linh trà bảo trà này giúp tăng ngộ đạo, ta uống ba ấm chỉ thấy... thức trắng đêm.',
      'nhún vai cười nhạt',
    ],
    [
      'Ngươi tính kế nhiều vậy, có hay quên mình để chìa khóa đâu không?',
      'Đó là bí mật cấp tông môn. Đừng hỏi nữa, kẻo ta lại phải dựng trận để tìm.',
      'ánh mắt lảng đi rất tự nhiên',
    ],
  ],
};

const LOCAL_BANTER = {
  governor: [
    [
      'Làm người đứng đầu một vùng chắc oai lắm?',
      'Oai chứ. Hôm qua ta oai phong xử hai nhà tranh nhau một con gà, tới nửa đêm.',
      'day day thái dương',
    ],
    [
      'Sổ sách nhiều thế này, ngài đọc hết thật sao?',
      'Ta đọc trang đầu và trang cuối. Trang giữa để dành cho kẻ định dối ta.',
      'gõ nhẹ lên chồng sổ',
    ],
  ],
  innkeeper: [
    [
      'Phòng rẻ nhất ở đây có gì đặc biệt không?',
      'Có chứ, nghe rất rõ tiếng ngáy của phòng đắt nhất.',
      'cười đến rung cả vai',
    ],
    [
      'Khách tu tiên trọ ở đây có khó chiều không?',
      'Chỉ khó lúc họ ngồi thiền ba ngày rồi cãi rằng mình mới thuê một đêm.',
      'gõ ngón tay lên sổ phòng',
    ],
  ],
  scholar: [
    [
      'Nghe đồn thư sinh như ngươi hay nợ tiền trà?',
      'Đó gọi là "giao dịch bằng thi văn". Đáng tiếc bà chủ quán bảo thơ hay không đổi được bát bún.',
      'đỏ mặt gấp quyển sách',
    ],
    [
      'Ngươi đọc sách cả đêm có ngộ ra đạo gì chưa?',
      'Ngộ ra một đại đạo: nến thơm đắt hơn cả sách, nên trời tối ta đành đi ngủ sớm.',
      'cười khổ xoa mắt',
    ],
    [
      'Ta muốn đặt một cái tên thật kêu cho công pháp tự nghĩ!',
      'Chớ đặt "Phá Thiên Diệt Địa Thần Công". Mới luyện khí đã gọi vậy, thiên kiếp nghe thấy nó cười cho rụng mây.',
      'bịt miệng cười nhã nhặn',
    ],
  ],
  merchant: [
    [
      'Giá hàng hôm nay có thể bớt theo tình nghĩa không?',
      'Tình nghĩa thì vô giá, nên ta không dám lấy tình nghĩa trừ vào linh thạch — sợ rẻ mạt mất tình!',
      'cười toe toét gảy bàn tính',
    ],
    [
      'Món đồ này nhìn hơi cũ, có phải bảo vật cổ không?',
      'Đúng rồi, cổ từ... sáng hôm qua. Bụi bặm tự nhiên để giữ linh khí đấy!',
      'nháy mắt lém lỉnh',
    ],
    [
      'Ta trả bằng "duyên phận" được không?',
      'Được chứ, nếu ông chủ nguồn hàng chịu nhận duyên phận thì ta biếu không cả sạp luôn.',
      'xua tay cười hiền hậu',
    ],
  ],
  sword: [
    [
      'Ta tưởng kiếm khách chỉ nói một chữ mỗi ngày?',
      'Hôm nay nói hơi nhiều. Trừ vào chỉ tiêu ngày mai vậy.',
      'nhấp một ngụm trà rồi im bặt hai nhịp',
    ],
    [
      'Luyện kiếm đến cảnh giới cao nhất là làm được gì?',
      'Chém dưa hấu không rơi một giọt nước, mà miếng nào cũng đều nhau như thước kẻ.',
      'nhìn thanh kiếm bọc vải rất nghiêm trang',
    ],
    [
      'Có từng lỡ vấp đá khi rút kiếm cho oai chưa?',
      'Đó là chiêu "Hạ Thân Tàng Kiếm". Ta luyện ba năm mới ngã được tự nhiên như thế.',
      'khẽ ho giả vờ nhìn mây',
    ],
  ],
  elder: [
    [
      'Lão có bí quyết sống lâu trăm tuổi không?',
      'Có: đừng bao giờ cãi nhau với người giữ kho thuốc, và đừng ăn thử linh quả khi chưa biết tên.',
      'vuốt râu cười khà khà',
    ],
    [
      'Hồi trẻ lão chắc phong lưu lắm nhỉ?',
      'Cũng gọi là được! Có lần lão thi thầm với con hạc trên núi... nó chê lão bay chậm quá nên bỏ đi mất.',
      'gật gù cười móm mém',
    ],
    [
      'Trẻ tuổi giờ tu hành vội quá lão nhỉ?',
      'Vội chứ! Thời lão phải ngồi ba năm mới thuộc một khẩu quyết, giờ các cháu vừa ăn mì vừa đòi độ kiếp.',
      'vỗ nhẹ tay vịn ghế cười hiền',
    ],
  ],
  youth: [
    [
      'Ngươi tập ngự kiếm tới đâu rồi?',
      'Tốt lắm rồi! Kiếm bay đi được ba trượng, còn ta thì... đáp thẳng xuống đống rơm phía sau.',
      'xoa lưng cười méo xệch',
    ],
    [
      'Sao nhìn mặt ngươi hớn hở thế?',
      'Hôm qua ta bế quan thử một đêm. Không tăng được tí tu vi nào, nhưng ngủ ngon nhất cả tháng nay!',
      'giơ hai ngón tay đầy tự hào',
    ],
    [
      'Nếu nhặt được bí kíp tuyệt thế, ngươi làm gì trước?',
      'Đọc xem nó có bắt nhịn ăn không đã. Công pháp nào cấm ăn mì nóng là ta xin kiếu!',
      'cười rạng rỡ ôm bụng',
    ],
  ],
  healer: [
    [
      'Uống thêm ít đan dược nữa cho mau lên cảnh giới nhé?',
      'Ấy chớ! Các ngươi nuốt đan như ăn kẹo thế này, ta bận lọc đan độc tới mức sắp phải tự kê thuốc cho mình.',
      'chống nạnh lắc đầu cười',
    ],
    [
      'Sắc mặt ta hôm nay trông có tiên khí không?',
      'Tiên khí thì chưa thấy, chỉ thấy khí sắc của người thức khuya cày linh thạch thôi.',
      'nheo mắt nhìn kỹ rồi bật cười',
    ],
    [
      'Thuốc đắng vậy có cách nào dễ uống hơn không?',
      'Có, bịt mũi uống một hơi rồi tưởng tượng nó là trà sữa hạnh nhân... dù thực ra vẫn đắng nghét.',
      'đưa chén trà cười tinh nghịch',
    ],
  ],
  guard: [
    [
      'Đứng gác cả ngày không thấy chán à?',
      'Không chán đâu. Ta đang đếm xem hôm nay có bao nhiêu tán tu đi nhầm đường mà vẫn giả vờ cực kỳ tự tin.',
      'cười khẽ bên bao đao',
    ],
    [
      'Ở cổng thành có gặp cao nhân bí ẩn bao giờ chưa?',
      'Có một ông lão đi ngang cứ lẩm bẩm "thiên cơ bất khả lộ"... hỏi kỹ hóa ra ông ấy quên đường về nhà.',
      'lắc đầu bật cười',
    ],
    [
      'Nếu rồng bay ngang cổng thành thì ngươi làm sao?',
      'Hỏi xem có mang lệnh bài nhập thành không đã. Quy củ là quy củ, rồng cũng phải xếp hàng!',
      'đứng thẳng lưng cực kỳ nghiêm túc',
    ],
  ],
  monk: [
    [
      'Ngài tu tĩnh tâm mãi không thấy đói à?',
      'Đói chứ! Hôm trước ngồi thiền giữa giờ ngọ, bụng kêu to tới mức chú tiểu tưởng chuông chùa reo sớm.',
      'chắp tay cười hiền lành',
    ],
    [
      'Có khi nào ngài muốn ném chuỗi hạt xuống sông không?',
      'Không ném, nhưng từng làm rơi xuống giếng... lặn mò mất nửa buổi mới ngộ ra câu "mọi vật đều vô thường".',
      'mỉm cười an nhiên',
    ],
    [
      'Làm sao để quên hết phiền não giữa đời?',
      'Cứ ăn no một bữa rồi ngủ một giấc sâu. Nếu vẫn còn phiền, thì ăn thêm bát nữa.',
      'lần chuỗi hạt cười ấm áp',
    ],
  ],
  beast: [
    [
      'Con linh thú kia trông lườm ta ghê thế?',
      'Đừng ngại, nó không ghét ngươi đâu. Nó chỉ đang cân nhắc xem túi lương của ngươi có mở khóa được không thôi.',
      'xoa đầu linh thú cười hiền',
    ],
    [
      'Huấn luyện thú hoang có cực không?',
      'Cũng bình thường. Ban đầu ta tưởng mình là chủ nhân, sau mới hiểu ta là người hầu đi nhặt cỏ cho chúng.',
      'nhún vai bật cười',
    ],
    [
      'Nghe nói linh thú biết nói tiếng người?',
      'Chưa thấy nói, nhưng lúc ta chia khẩu phần ít đi thì ánh mắt nó rõ ràng đang mắng ta rất trôi chảy.',
      'nheo mắt cười bên bờ rào',
    ],
  ],
};

function makeMsg(id, side, speaker, textVi, gestureVi = '') {
  return {
    id,
    side,
    speaker: String(speaker || ''),
    gestureVi: String(gestureVi || ''),
    textVi: String(textVi || ''),
  };
}

function buildContextLine(ctx, kind, npc, seed) {
  if (kind === 'hero' && ctx.isNemesis) {
    return pick([
      `Chuyện cũ chưa nguôi đâu, ${ctx.honorific}. Ở ${ctx.city.nameVi} này đường hẹp lắm, chớ tưởng ta đã quên.`,
      `Ngươi dám đứng trước mặt ta nói chuyện? Hôm nay tạm giữ lễ, nhưng món nợ kia vẫn còn đó.`,
    ], seed);
  }
  if (kind === 'hero' && ctx.isSpouse) {
    return pick([
      `Thấy ${ctx.honorific} bôn ba từ ${ctx.npcCity.nameVi} tới tận đây, nhớ đừng ôm hết chuyện nặng vào mình.`,
      `Trời chuyển tiết ${ctx.solarTerm}, ta vẫn luôn để ý tin tức của ${ctx.honorific} giữa dòng thế sự.`,
    ], seed);
  }
  if (ctx.cityMarkNote) {
    return `Chuyện vừa qua ở ${ctx.city.nameVi} vẫn còn được nhắc mãi: ${ctx.cityMarkNote}`;
  }
  if (ctx.activeWar) {
    return `Bốn phía ${ctx.city.nameVi} đang có tiếng trống trận. Người trong thành ai nấy đều phòng bị chặt chẽ hơn.`;
  }
  if (ctx.activeShock) {
    const pct = Math.round((int(ctx.activeShock.factorPermilleDelta, 0)) / 10);
    const dir = pct >= 0 ? 'tăng mạnh' : 'giảm rõ rệt';
    return `Gần đây ở phường thị ${ctx.city.nameVi}, giá cả đang ${dir}: ${ctx.activeShock.reasonVi || 'nguồn hàng biến động'}.`;
  }
  if (kind === 'hero' && ctx.latestMemory?.textVi) {
    return `Ta vẫn nhớ lần trước: ${ctx.latestMemory.textVi}`;
  }
  if (ctx.nearbyGate) {
    return `Nghe nói quanh ${ctx.city.nameVi} vừa mở liệt phùng "${ctx.nearbyGate.titleVi}". Người đi săn cơ duyên đang đổ về.`;
  }
  if (kind === 'hero' && ctx.dyn?.goalLabelVi) {
    return `Dạo này ta đang bận ${ctx.dyn.goalLabelVi.toLowerCase()}. ${ctx.city.primarySpecialtyVi ? `Nơi này nổi tiếng với ${ctx.city.primarySpecialtyVi}, rất hợp dừng chân.` : ''}`.trim();
  }
  if (ctx.latestFeed?.titleVi) {
    return `Đường xa vừa truyền về tin mới: "${ctx.latestFeed.titleVi}". ${ctx.solarTerm} đến rồi, thiên thời cũng đang đổi.`;
  }
  if (seed % 2 === 0) {
    const quip = kind === 'hero'
      ? pick(HERO_BANTER[ctx.persona?.code] ?? HERO_BANTER.righteous, seed + 7)
      : pick(LOCAL_BANTER[npc.role] ?? LOCAL_BANTER.scholar, seed + 7);
    if (quip?.[1]) return quip[1];
  }
  return `Tiết ${ctx.solarTerm} ở ${ctx.city.nameVi} dễ chịu thật. ${ctx.city.primarySpecialtyVi ? `Nếu rảnh, ${ctx.honorific} ghé xem đặc sản ${ctx.city.primarySpecialtyVi} nhé.` : 'Rất hợp ngồi uống trà hàn huyên.'}`;
}

function buildPlayerReply(ctx, kind, tierKey, seed) {
  if (kind === 'hero' && ctx.isNemesis) {
    return pick([
      `Ân oán trước kia cứ để thời gian phân xử. Hôm nay ta chỉ muốn nghe thẳng một lời từ ngươi.`,
      `Ta không tránh mặt ngươi đâu. Nói xong đôi câu này, đường ai nấy đi.`,
    ], seed);
  }
  if (kind === 'hero' && ctx.isSpouse) {
    return pick([
      `Có ngươi bên cạnh lắng nghe, mọi mỏi mệt dọc đường đều tan bớt phân nửa.`,
      `Ta nhớ rồi. Xong việc ở ${ctx.city.nameVi}, ta sẽ ở lại cùng ngươi lâu hơn.`,
    ], seed);
  }
  const byTier = {
    stranger: [
      `Đa tạ đã tiếp lời. Ta mới tới ${ctx.city.nameVi}, vẫn còn nhiều điều muốn hỏi thăm.`,
      `Lời này rất đáng nghe. Mời ngươi dùng trà, ta cũng xin góp một câu chuyện nhỏ.`,
      `Đừng cười ta nhé, mới bước vào ${ctx.city.nameVi} ta đã suýt lạc ngay trước quán trà.`,
    ],
    known: [
      `Nghe ngươi nói mà sáng mắt ra. Dạo này ta cũng hay để ý chuyện quanh ${ctx.city.nameVi}.`,
      `Đúng là người am hiểu vùng này. Ta vẫn nhớ lần trước mình trò chuyện rất hợp.`,
      `Hôm nay chưa vội đi bế quan, ghé ngồi nghe ngươi kể vài chuyện vui cho nhẹ đầu.`,
    ],
    warm: [
      `Nói chuyện với ngươi lúc nào cũng nhẹ lòng. Lần sau có việc gì cần, cứ nhắn ta một tiếng.`,
      `Thú vị thật! Trên đường tu hành hiếm có dịp ngồi thảnh thơi thế này.`,
      `Bế quan cả tuần không mệt bằng đi ngang phường thị mà giữ chặt túi linh thạch đâu!`,
    ],
    close: [
      `Hảo hữu nói lời thật lòng thì ta cũng chẳng giấu. Đường sắp tới, ta còn muốn đồng hành nhiều hơn.`,
      `Trà ngon lại gặp tri âm, thật hiếm có một buổi an nhàn như hôm nay.`,
      `Gặp tri kỷ mà không tán vài câu cười cho sảng khoái thì phí cả buổi trà ngon!`,
    ],
  };
  return pick(byTier[tierKey] || byTier.stranger, seed);
}

function buildTopicMessages(state, resolved, topicKey, nextSeq) {
  const affinity = affinityOf(state, resolved.id);
  const ctx = gatherContext(state, resolved, affinity);
  const seed = seedOf(state, resolved.id, affinity, `topic:${topicKey}:${nextSeq}`);
  const isHero = resolved.kind === 'hero';
  const npc = resolved.npc;
  const roleVoice = !isHero ? (LOCAL_ROLE_VOICE[npc.role] ?? LOCAL_ROLE_VOICE.scholar) : null;
  const personaCode = isHero ? (ctx.persona?.code || 'righteous') : null;
  const personaVoice = isHero ? (HERO_PERSONA_VOICE[personaCode] ?? HERO_PERSONA_VOICE.righteous) : null;
  const gesture = isHero ? pick(personaVoice.gesture, seed) : pick(roleVoice.gesture, seed);

  let playerText = '';
  let npcText = '';
  let npcGesture = gesture;

  if (topicKey === 'banter') {
    if (isHero && ctx.isNemesis) {
      playerText = 'Này, đứng căng thẳng mãi không mỏi vai à? Cười thử một cái xem có đáng sợ hơn không.';
      npcText = 'Hừ... hôm nay ta tạm nín cười cho ngươi đỡ mất mặt. Đợi lần sau so chiêu rồi cười luôn thể.';
      npcGesture = 'khóe môi giật nhẹ nhưng cố giữ vẻ lạnh lùng';
    } else if (isHero && ctx.isSpouse) {
      playerText = 'Này đạo lữ, nếu sau này cả hai ta phi thăng rồi mà vẫn cãi nhau xem tối nay ăn gì thì sao?';
      npcText = 'Thì ngươi đi nấu, ta ngồi thưởng trà bình phẩm. Khế ước đạo lữ không ghi điều đó à?';
      npcGesture = 'bật cười nhẹ nhàng, ánh mắt lấp lánh';
    } else {
      const pool = isHero
        ? (HERO_BANTER[personaCode] ?? HERO_BANTER.righteous)
        : (LOCAL_BANTER[npc.role] ?? LOCAL_BANTER.scholar);
      const picked = pick(pool, seed);
      playerText = picked?.[0] || 'Kể ta nghe một chuyện vui quanh đây đi!';
      npcText = picked?.[1] || 'Chuyện vui nhất hôm nay là trà vẫn còn nóng mà người nghe cũng chịu ngồi yên.';
      npcGesture = picked?.[2] || gesture;
    }
  } else if (topicKey === 'city') {
    playerText = `Ngươi thấy tình hình ${ctx.city.nameVi} dạo này thế nào?`;
    if (ctx.cityMarkNote) {
      npcText = `${ctx.city.nameVi} hiện vẫn còn lưu dấu ấn việc cũ: ${ctx.cityMarkNote} Nhìn chung dân tình đang đổi sắc từng ngày.`;
    } else if (ctx.activeWar) {
      npcText = `Loạn lạc đang áp sát ${ctx.city.nameVi}. Người ra vào đều vội vã, đêm xuống cửa thành đóng sớm hơn hẳn.`;
    } else {
      const spec = ctx.city.primarySpecialtyVi ? `đặc sản ${ctx.city.primarySpecialtyVi}` : 'linh vật quanh vùng';
      npcText = `${ctx.city.nameVi} thuộc ${ctx.city.regionVi || 'Cửu Châu'}, mùa ${ctx.season.label.toLowerCase()} này nổi bật nhất là ${spec}. Đi dạo kỹ một vòng có khi gặp duyên hay.`;
    }
  } else if (topicKey === 'dao') {
    playerText = `Ta đang ở cảnh giới ${ctx.tierName}, muốn xin nghe vài lời về đạo tu hành.`;
    if (isHero) {
      if (ctx.isNemesis) {
        npcText = `Muốn bàn đạo với ta? Trước hết hãy giữ vững đôi chân khi đối mặt với sát ý của người khác đi đã.`;
      } else {
        npcText = `Ta từng dốc tâm vào "${npc.skillNameVi}". ${npc.skillDescVi || ''} ${ctx.daoPath ? `Với người theo ${ctx.daoPath.nameVi}, chớ nóng vội mà làm rạn căn cơ.` : 'Căn cơ vững thì đột phá mới nhẹ.'}`.trim();
      }
    } else {
      npcText = roleVoice.topicDao(ctx);
    }
  } else if (topicKey === 'rumor') {
    playerText = `Dạo gần đây quanh vùng có tin đồn nào đáng chú ý không?`;
    if (ctx.activeShock) {
      npcText = `Ngay tại ${ctx.city.nameVi} thôi: ${ctx.activeShock.reasonVi || 'giá cả biến động mạnh'}. Ai nhanh chân nắm nhịp trước sẽ có lợi.`;
    } else if (ctx.nearbyGate) {
      npcText = `Có tin một liệt phùng "${ctx.nearbyGate.titleVi}" vừa hiện gần đây. Tán tu từ các thành lân cận đang rủ nhau kéo tới.`;
    } else if (ctx.latestFeed?.titleVi) {
      npcText = `Khách đường xa mới kể: "${ctx.latestFeed.titleVi}". ${ctx.latestFeed.bodyVi || ''}`.trim();
    } else {
      const near = citiesNear(ctx.city.id)[0];
      npcText = near
        ? `Quanh ${ctx.city.nameVi} tạm yên bình. Muốn tìm biến động mới, ${ctx.honorific} thử ghé sang ${near.nameVi} xem sao.`
        : `Mấy ngày nay trời êm gió lặng, chưa có tin lớn nào lọt vào phố thị.`;
    }
  } else {
    playerText = `Lâu rồi không hỏi, bản thân ngươi dạo này có chuyện gì bận tâm không?`;
    if (isHero) {
      if (ctx.isNemesis) {
        npcText = `Chuyện riêng của ta không tới lượt ngươi bận tâm. Chỉ cần nhớ rằng ta luôn để mắt tới bước đi tiếp theo của ngươi.`;
      } else if (ctx.latestMemory?.textVi) {
        npcText = `Lòng ta vẫn canh cánh chuyện này: ${ctx.latestMemory.textVi} ${ctx.allyNames.length ? `Còn ${ctx.allyNames.join(', ')} dạo này vẫn thư từ qua lại.` : ''}`.trim();
      } else {
        const allies = ctx.allyNames.length ? `Đồng hữu hay nhắc tới ta có ${ctx.allyNames.join(', ')}.` : '';
        const rivals = ctx.rivalNames.length ? `Kẻ khiến ta phải đề phòng thì có ${ctx.rivalNames.join(', ')}.` : '';
        npcText = `${npc.bioVi || ''} ${allies} ${rivals}`.trim();
      }
    } else {
      npcText = `${npc.bioVi || ''} Mùa ${ctx.season.label.toLowerCase()} này công việc đều đặn, gặp được người biết lắng nghe như ${ctx.honorific} là vui rồi.`.trim();
    }
  }

  return [
    makeMsg(`t${nextSeq}_p`, 'player', ctx.playerName, playerText),
    makeMsg(`t${nextSeq + 1}_n`, 'npc', npc.nameVi, npcText, npcGesture),
  ];
}

function buildTopicsList(askedTopics = []) {
  const askedSet = new Set(Array.isArray(askedTopics) ? askedTopics : []);
  return VALID_TOPICS.map((key) => ({
    key,
    label: TOPIC_LABELS[key],
    asked: askedSet.has(key),
  }));
}

function normalizeLogToDialogue(state, resolved, log, { isReplay = true, summaryVi = '' } = {}) {
  const npc = resolved.npc;
  const affinity = affinityOf(state, resolved.id);
  const ctx = gatherContext(state, resolved, affinity);
  const before = clampAffinity(log.affinityBefore ?? affinity);
  const after = clampAffinity(log.affinityAfter ?? affinity);
  return {
    npcId: resolved.id,
    npcKind: resolved.kind,
    npcName: npc.nameVi,
    npcSubtitle: resolved.kind === 'hero'
      ? `${npc.titleVi} · ${ctx.persona?.labelVi || 'Danh sĩ'}`
      : npc.titleVi,
    npcPortrait: resolved.kind === 'hero' ? portraitForHero(npc) : npc.portrait,
    playerName: ctx.playerName,
    playerPortrait: playerPortrait(state.player?.gender),
    cityName: ctx.city.nameVi,
    dateShort: log.dateShort || ctx.dateShort,
    tone: log.tone || ctx.tone,
    affinity: {
      before,
      after,
      delta: after - before,
      label: affinityLabel(after),
      max: 100,
    },
    staminaCost: int(log.staminaCost, 0),
    sceneVi: log.sceneVi || `${ctx.city.nameVi} · ${ctx.solarTerm}`,
    summaryVi: summaryVi || log.summaryVi || 'Đã ghi lại cuộc trò chuyện hôm nay.',
    isReplay,
    messages: Array.isArray(log.messages) ? log.messages.map((m) => ({ ...m })) : [],
    topics: buildTopicsList(log.askedTopics),
  };
}

export function buildNpcChatDialogue(state, npcId, options = {}) {
  const resolved = resolveNpc(npcId);
  if (!resolved) throw new SimError('npc.not_found', 'Không tìm thấy nhân vật này.');
  const npc = resolved.npc;
  const affinityAfter = clampAffinity(options.affinityAfter ?? affinityOf(state, resolved.id));
  const affinityBefore = clampAffinity(options.affinityBefore ?? affinityAfter);
  const staminaCost = Math.max(0, int(options.staminaCost, 0));
  const isReplay = Boolean(options.isReplay);
  const isCasual = Boolean(options.casual);
  const ctx = gatherContext(state, resolved, affinityAfter);
  const tierKey = affinityTier(affinityAfter);
  const seed = seedOf(state, resolved.id, affinityAfter, isCasual ? 'casual' : 'full');

  const isHero = resolved.kind === 'hero';
  const personaVoice = isHero ? (HERO_PERSONA_VOICE[ctx.persona?.code] ?? HERO_PERSONA_VOICE.righteous) : null;
  const roleVoice = !isHero ? (LOCAL_ROLE_VOICE[npc.role] ?? LOCAL_ROLE_VOICE.scholar) : null;

  const sceneVi = isHero ? personaVoice.scene(ctx) : (KEEPER_SCENES[ctx.placeKind] ?? roleVoice.scene)(ctx);
  const g1 = isHero ? pick(personaVoice.gesture, seed + 1) : pick(roleVoice.gesture, seed + 1);

  let greetText;
  if (isHero && ctx.isNemesis) {
    greetText = `Không ngờ lại gặp ${ctx.honorific} ở ${ctx.city.nameVi}. Có lời gì thì nói nhanh đi.`;
  } else if (isHero && ctx.isSpouse) {
    greetText = `${ctx.honorific}! Ngồi xuống bên ta nghỉ chút, dọc đường gió bụi hẳn mệt lắm rồi.`;
  } else if (isHero) {
    greetText = personaVoice.greet[tierKey](npc.nameVi, ctx.honorific);
  } else {
    greetText = roleVoice.greet[tierKey](ctx.honorific);
  }

  const hasHotContext = Boolean(
    ctx.cityMarkNote
    || ctx.activeWar
    || ctx.activeShock
    || ctx.nearbyGate
    || (isHero && ctx.latestMemory?.textVi)
  );
  const contextText = buildContextLine(ctx, resolved.kind, npc, seed + 4);
  const npcLine = hasHotContext
    ? `${greetText} ${contextText}`
    : (seed % 2 === 0 ? contextText : greetText);

  const messages = [
    makeMsg('m1', 'npc', npc.nameVi, npcLine, g1),
    makeMsg('m2', 'player', ctx.playerName, buildPlayerReply(ctx, resolved.kind, tierKey, seed + 2)),
  ];

  const delta = affinityAfter - affinityBefore;
  const summaryVi = isCasual
    ? 'Tán gẫu ngắn (không tốn thể lực, không đổi giao tình)'
    : [
      staminaCost > 0 ? `-${staminaCost} thể lực` : '',
      delta !== 0 ? `${delta > 0 ? '+' : ''}${delta} giao tình (${affinityAfter}/100)` : `Giao tình ${affinityAfter}/100`,
      isHero && !isReplay ? '-3 tâm ma' : '',
    ].filter(Boolean).join(' · ');

  return {
    npcId: resolved.id,
    npcKind: resolved.kind,
    npcName: npc.nameVi,
    npcSubtitle: isHero
      ? `${npc.titleVi} · ${ctx.persona?.labelVi || 'Danh sĩ'}`
      : npc.titleVi,
    npcPortrait: isHero ? portraitForHero(npc) : npc.portrait,
    playerName: ctx.playerName,
    playerPortrait: playerPortrait(state.player?.gender),
    cityName: ctx.city.nameVi,
    dateShort: ctx.dateShort,
    tone: ctx.tone,
    affinity: {
      before: affinityBefore,
      after: affinityAfter,
      delta,
      label: affinityLabel(affinityAfter),
      max: 100,
    },
    staminaCost,
    sceneVi,
    summaryVi,
    isReplay,
    messages,
    topics: buildTopicsList(options.askedTopics),
  };
}

/** Kept as a no-op so callers do not accumulate chat history bloat inside the save file. */
export function saveNpcChatLog() {}

export function openNpcChatDialogue(state, npcId) {
  const resolved = resolveNpc(npcId);
  if (!resolved) throw new SimError('npc.not_found', 'Không tìm thấy nhân vật này.');
  const here = int(state.player?.currentCityId, 1);

  if (resolved.kind === 'local' && resolved.npc.cityId !== here) {
    const city = findCity(resolved.npc.cityId);
    throw new SimError('local.away', `${resolved.npc.nameVi} đang ở ${city?.nameVi ?? 'thành khác'}.`);
  }

  const aff = affinityOf(state, resolved.id);
  const dialogue = buildNpcChatDialogue(state, resolved.id, {
    kind: resolved.kind,
    affinityBefore: aff,
    affinityAfter: aff,
    staminaCost: 0,
    isReplay: true,
    casual: true,
  });
  return { message: `Trò chuyện nhanh cùng ${resolved.npc.nameVi}.`, daysAdvanced: 0, dialogue };
}

export function askNpcChatTopic(state, npcId, topicKey, options = {}) {
  const resolved = resolveNpc(npcId);
  if (!resolved) throw new SimError('npc.not_found', 'Không tìm thấy nhân vật này.');
  const cleanTopic = String(topicKey ?? '').trim();
  if (!VALID_TOPICS.includes(cleanTopic)) {
    throw new SimError('npc_chat.invalid_topic', 'Chủ đề trò chuyện không hợp lệ.');
  }

  const here = int(state.player?.currentCityId, 1);
  if (resolved.kind === 'local' && resolved.npc.cityId !== here) {
    const city = findCity(resolved.npc.cityId);
    throw new SimError('local.away', `${resolved.npc.nameVi} đang ở ${city?.nameVi ?? 'thành khác'}.`);
  }

  const aff = affinityOf(state, resolved.id);
  const ctx = gatherContext(state, resolved, aff);
  const isHero = resolved.kind === 'hero';
  const personaVoice = isHero ? (HERO_PERSONA_VOICE[ctx.persona?.code] ?? HERO_PERSONA_VOICE.righteous) : null;
  const roleVoice = !isHero ? (LOCAL_ROLE_VOICE[resolved.npc.role] ?? LOCAL_ROLE_VOICE.scholar) : null;
  const sceneVi = isHero ? personaVoice.scene(ctx) : (KEEPER_SCENES[ctx.placeKind] ?? roleVoice.scene)(ctx);
  const newMessages = buildTopicMessages(state, resolved, cleanTopic, 1);

  const prevAsked = Array.isArray(options?.prevAskedTopics) ? options.prevAskedTopics.filter((t) => VALID_TOPICS.includes(t)) : [];
  const askedTopics = Array.from(new Set([...prevAsked, cleanTopic]));
  const updatedDialogue = normalizeLogToDialogue(state, resolved, {
    dateShort: ctx.dateShort,
    tone: ctx.tone,
    affinityBefore: aff,
    affinityAfter: aff,
    staminaCost: 0,
    sceneVi,
    summaryVi: `${TOPIC_LABELS[cleanTopic]} (không tốn thể lực, không đổi giao tình)`,
    askedTopics,
    messages: newMessages,
  }, { isReplay: true });

  return {
    message: `${resolved.npc.nameVi} đáp lời về "${TOPIC_LABELS[cleanTopic]}".`,
    daysAdvanced: 0,
    dialogue: updatedDialogue,
    newMessages,
  };
}

export function executeNpcChatCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  const action = parts[1];
  const npcId = parts[2];
  if (action === 'open') return openNpcChatDialogue(state, npcId);
  if (action === 'topic') return askNpcChatTopic(state, npcId, parts[3]);
  throw new SimError('npc_chat.invalid_command', `Lệnh trò chuyện không hợp lệ: ${commandId}.`);
}

export function previewNpcChatCommand(state, commandId) {
  const parts = String(commandId ?? '').split(':');
  const action = parts[1];
  const resolved = resolveNpc(parts[2]);
  if (!resolved) return 'Mở khung trò chuyện với nhân vật.';
  if (action === 'open') {
    return `Mở khung chat với ${resolved.npc.nameVi} (xem lại hội thoại & hỏi thêm chủ đề, không tốn thể lực).`;
  }
  if (action === 'topic') {
    const label = TOPIC_LABELS[parts[3]] || 'chủ đề mới';
    return `Hỏi ${resolved.npc.nameVi} về "${label}" (không tốn thể lực, không đổi giao tình).`;
  }
  return `Trò chuyện với ${resolved.npc.nameVi}.`;
}
