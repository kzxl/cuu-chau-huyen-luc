/** Everyday places that every city, town, and village has: an inn, a clinic, and a shop, each with a keeper. */
import { chargeLiquid } from '../core/ledger.js';
import { SimError } from '../core/state.js';
import { findCity } from '../core/world-data.js';
import { keeperOfPlace } from './local-npcs.js';
import { recoverByRest } from './resting.js';
import { assertFreeToPassTime } from './session-guard.js';
import { ensureWoundsState } from './soul-puppets-wounds.js';
import { currentWildSite } from './wilderness.js';

const DETOX_AMOUNT = 25;

/** `named` finds the city's own landmark that serves as this place, so a known name is kept. */
export const CITY_PLACES = [
  {
    kind: 'inn',
    nameVi: 'Khách điếm',
    named: /khách điếm|trà lâu|trà quán|trà điện|tửu quán|quán trà|quán trọ|quán rượu|dịch trạm/i,
    sceneVi: 'Bếp lửa còn đỏ, mấy bàn khách đường xa đang hạ giọng nói chuyện. Tiểu nhị vắt khăn lên vai, chờ nghe bạn gọi gì.',
    choices: [
      { key: 'room', label: 'Thuê phòng nghỉ một đêm', cost: 40, days: 1, effectVi: 'Thể lực +80, mệt mỏi -45, căng thẳng -35', rest: { stamina: 80, fatigue: 45, stress: 35 } },
      { key: 'suite', label: 'Thuê thượng phòng, mời lang trung', cost: 150, days: 2, effectVi: 'Hồi đầy thể lực, hết mệt mỏi, chữa 1 vết thương nặng nhất', needs: 'wound', rest: { stamina: 999, fatigue: 100, stress: 60 }, heal: 1 },
    ],
  },
  {
    kind: 'clinic',
    nameVi: 'Y quán',
    named: /y xá|dược đường|dược quán|dược vương đường/i,
    sceneVi: 'Mùi thuốc sắc thoảng ra tận cửa. Sau dãy ngăn kéo gỗ, có người đang bắt mạch cho một đứa trẻ.',
    choices: [
      { key: 'heal', label: 'Chữa vết thương nặng nhất', cost: 80, days: 1, effectVi: 'Khỏi 1 vết thương', needs: 'wound', heal: 1 },
      { key: 'heal_all', label: 'Chữa hết thương tích', cost: 140, days: 2, effectVi: 'Khỏi mọi vết thương', needs: 'wounds', heal: Infinity },
      { key: 'detox', label: 'Ngâm thuốc giải đan độc', cost: 100, days: 1, effectVi: `Đan độc -${DETOX_AMOUNT}`, needs: 'toxicity', detox: DETOX_AMOUNT },
    ],
  },
  {
    kind: 'shop',
    nameVi: 'Tiệm hàng',
    named: /^chợ |chợ biển|thị$|thương quán|lều thương|linh phường/i,
    sceneVi: 'Hàng chất cao tới xà nhà, giá viết phấn trên bảng gỗ, xóa đi viết lại nhiều lần trong ngày.',
    choices: [
      { key: 'trade', label: 'Xem hàng, mua bán', openScreen: 'trade.bazaar', effectVi: 'Mở Phường Thị' },
      { key: 'store', label: 'Gửi tiền, thuê kho', openScreen: 'trade.treasury', effectVi: 'Mở Tiền Trang và kho hàng' },
    ],
  },
];

const NEEDS = {
  wound: { textVi: 'cần đang bị thương', isMet: (state) => activeWounds(state).length >= 1 },
  wounds: { textVi: 'cần từ 2 vết thương', isMet: (state) => activeWounds(state).length >= 2 },
  toxicity: { textVi: 'cần đang có đan độc', isMet: (state) => (state.cultivation?.pillToxicity ?? 0) > 0 },
};

function activeWounds(state) {
  const today = state.clock?.dayIndex ?? 0;
  return ensureWoundsState(state).filter((w) => w.healDay > today);
}

function placeOf(kind) {
  const place = CITY_PLACES.find((p) => p.kind === kind);
  if (!place) throw new SimError('place.not_found', 'Không có nơi này trong thành.');
  return place;
}

function hereOf(state) {
  return findCity(state.player?.currentCityId ?? 1);
}

/** A landmark may suit two places by its name; the first place in the list keeps it. */
function placeNameVi(city, place) {
  const taken = new Set();
  for (const p of CITY_PLACES) {
    const own = (city.sublocations || []).find((name) => !taken.has(name) && p.named.test(name));
    if (own) taken.add(own);
    if (p.kind === place.kind) return own ?? place.nameVi;
  }
  return place.nameVi;
}

function priceIn(city, cost) {
  return Math.max(1, Math.round(cost * (city.priceFactorPermille ?? 1000) / 1000));
}

/** Why the choice cannot be taken now, or null. */
function blockedVi(state, city, choice) {
  if (choice.needs && !NEEDS[choice.needs].isMet(state)) return `Chưa làm được: ${NEEDS[choice.needs].textVi}`;
  if (choice.cost && (state.ledger?.liquid ?? 0) < priceIn(city, choice.cost)) return 'Không đủ linh thạch';
  return null;
}

/** Short list for the city panel. Empty in the wilds, where there is nobody to serve you. */
export function listPlaces(state) {
  const city = hereOf(state);
  if (!city || currentWildSite(state)) return [];
  return CITY_PLACES.map((place) => {
    const keeper = keeperOfPlace(city.id, place.kind);
    return { kind: place.kind, nameVi: placeNameVi(city, place), keeperVi: keeper.nameVi, portrait: keeper.portrait };
  });
}

export function placeView(state, kind) {
  const city = hereOf(state);
  const place = placeOf(kind);
  const keeper = keeperOfPlace(city.id, kind);
  return {
    kind,
    nameVi: placeNameVi(city, place),
    cityVi: city.nameVi,
    sceneVi: place.sceneVi,
    keeper: { id: keeper.id, nameVi: keeper.nameVi, titleVi: keeper.titleVi, portrait: keeper.portrait },
    choices: place.choices.map((choice) => ({
      label: choice.label,
      cost: choice.cost ? priceIn(city, choice.cost) : 0,
      days: choice.days ?? 0,
      effectVi: choice.effectVi,
      blockedVi: blockedVi(state, city, choice),
      openScreen: choice.openScreen ?? null,
      commandId: choice.openScreen ? null : `place:do:${kind}:${choice.key}`,
    })),
  };
}

function healWorst(state, count) {
  const cured = activeWounds(state).sort((a, b) => b.combatPenaltyPct - a.combatPenaltyPct).slice(0, count);
  state.player.wounds = state.player.wounds.filter((w) => !cured.includes(w));
  return cured;
}

function takeChoice(state, kind, key) {
  const city = hereOf(state);
  const place = placeOf(kind);
  const choice = place.choices.find((c) => c.key === key && !c.openScreen);
  if (!choice) throw new SimError('place.choice', 'Nơi này không có việc đó.');
  assertFreeToPassTime(state);
  const blocked = blockedVi(state, city, choice);
  if (blocked) throw new SimError('place.blocked', `${blocked}.`);
  const nameVi = placeNameVi(city, place);
  const cost = priceIn(city, choice.cost);
  chargeLiquid(state, cost, 'place.service', `${choice.label} tại ${nameVi}, ${city.nameVi}`, 'city-places');
  const notes = [];
  if (choice.rest) {
    recoverByRest(state, { ...choice.rest, days: choice.days });
    notes.push(`thể lực ${state.player.stamina}/${state.player.maxStamina}, mệt mỏi ${state.player.fatigue}`);
  }
  if (choice.heal) notes.push(`khỏi ${healWorst(state, choice.heal).map((w) => w.titleVi).join(', ')}`);
  if (choice.detox) {
    const c = state.cultivation;
    c.pillToxicity = Math.max(0, c.pillToxicity - choice.detox);
    notes.push(`đan độc còn ${c.pillToxicity}`);
  }
  return {
    message: `${choice.label} (${cost} linh thạch, ${choice.days} ngày): ${notes.join('; ')}.`,
    daysAdvanced: choice.days,
    placeKind: kind,
  };
}

/** `place:open:<kind>` looks inside; `place:do:<kind>:<choice>` pays and spends the days. */
export function executePlaceCommand(state, commandId) {
  const [, action, kind, key] = String(commandId ?? '').split(':');
  if (currentWildSite(state)) throw new SimError('place.outside', 'Đang ở ngoài thành. Hãy về thành trước.');
  if (action === 'do') return takeChoice(state, kind, key);
  if (action !== 'open') throw new SimError('place.invalid', 'Lệnh không hợp lệ.');
  const view = placeView(state, kind);
  return { message: `Ngươi bước vào ${view.nameVi}.`, daysAdvanced: 0, placeKind: kind };
}
