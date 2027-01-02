/** Lịch Luyện · Huyền Cảnh: open gates first, then places open to the player, places on cooldown, and the rest folded by realm. */
import { CULTIVATION_TIERS, MYSTIC_REALMS, findCity, getCelestialPhenomenon } from '../core/world-data.js';
import { bloodMetric } from '../core/state-utils.js';
import { renderGatesSection } from './gates.js';
import { renderPartySection } from './party.js';
import { cooldownDays, realmTierName } from './world-mystic.js';
import { getEndlessTowerView } from './endless-tower.js';

/** Late in the game most places are open; the best ones stay in view and the rest fold away. */
const MAX_OPEN_SHOWN = 8;

/** These two favour every place alike, so marking single rows would say nothing. */
const UNIVERSAL_PHENOMENA = new Set(['nine_stars', 'qi_tide']);

/** Places a phenomenon names in its own bonus, whatever their element. */
const FAVOURED_REALMS = {
  azure_dragon: ['eastern_sea_dragon_palace', 'immortal_mist_isle'],
  heavenly_thunder: ['starfall_desert', 'jade_sword_pavilion'],
  purple_qi: ['southern_ridge_grotto', 'eastern_peak_altar'],
};

function resonates(realm, celestial) {
  if (UNIVERSAL_PHENOMENA.has(celestial.code)) return false;
  return realm.element === celestial.element || Boolean(FAVOURED_REALMS[celestial.code]?.includes(realm.code));
}

/** 10 bespoke ink-wash realm landscape archetypes in public/assets/scenes/realms/. */
export const REALM_ART_CODES = Object.freeze([
  'realm_jade_peak',
  'realm_immortal_isle',
  'realm_abyssal_palace',
  'realm_spirit_forest',
  'realm_volcanic_forge',
  'realm_sword_pavilion',
  'realm_star_desert',
  'realm_frozen_abyss',
  'realm_thunder_sanctum',
  'realm_nether_grotto',
]);

const REALM_ART_MAP = Object.freeze({
  jade_pool_peak: 'realm_jade_peak',
  immortal_mist_isle: 'realm_immortal_isle',
  northern_sea_abyss: 'realm_frozen_abyss',
  myriad_beast_spirit_valley: 'realm_spirit_forest',
  vermilion_volcano: 'realm_volcanic_forge',
  eastern_peak_altar: 'realm_jade_peak',
  southern_ridge_grotto: 'realm_nether_grotto',
  eastern_sea_dragon_palace: 'realm_abyssal_palace',
  jade_sword_pavilion: 'realm_sword_pavilion',
  starfall_desert: 'realm_star_desert',
  broken_sky_pillar: 'realm_jade_peak',
  square_peak_isle: 'realm_immortal_isle',
  returning_ruin_maelstrom: 'realm_abyssal_palace',
  nether_spring_valley: 'realm_nether_grotto',
  white_tiger_desert: 'realm_star_desert',
  fox_hill_realm: 'realm_spirit_forest',
  purple_star_terrace: 'realm_thunder_sanctum',
  divine_farmer_garden: 'realm_spirit_forest',
  thunder_pool: 'realm_thunder_sanctum',
  asura_battlefield: 'realm_volcanic_forge',
  azure_luan_peak: 'realm_sword_pavilion',
  azure_sea_gate: 'realm_abyssal_palace',
  nine_nether_river: 'realm_nether_grotto',
  heavenly_alchemy_peak: 'realm_volcanic_forge',
  aurora_river: 'realm_frozen_abyss',
  sun_ring_gate: 'realm_star_desert',
  gods_hall: 'realm_jade_peak',
  world_tree: 'realm_spirit_forest',
  hanging_garden: 'realm_immortal_isle',
  vulture_peak: 'realm_jade_peak',
  naga_lake: 'realm_abyssal_palace',
  dragon_descent_bay: 'realm_immortal_isle',
  sunken_kingdom: 'realm_abyssal_palace',
  thunderbird_tower: 'realm_thunder_sanctum',
  feathered_cenote: 'realm_abyssal_palace',
  golden_lake: 'realm_jade_peak',
  sky_mirror: 'realm_nether_grotto',
  dreamtime_rock: 'realm_star_desert',
  polar_dragon_sleep: 'realm_frozen_abyss',
  eye_of_sand: 'realm_star_desert',
  mammoth_graveyard: 'realm_frozen_abyss',
  sumeru_peak: 'realm_jade_peak',
  great_lizard_isle: 'realm_immortal_isle',
  thousand_pillar_sands: 'realm_star_desert',
  bull_king_maze: 'realm_volcanic_forge',
  silver_ape_forest: 'realm_spirit_forest',
  aeon_stone_chasm: 'realm_thunder_sanctum',
  lost_plateau: 'realm_nether_grotto',
  basalt_water_city: 'realm_abyssal_palace',
  under_ice_lake: 'realm_frozen_abyss',
  singing_ice_gate: 'realm_frozen_abyss',
  eternal_night_throne: 'realm_frozen_abyss',
  feathered_sun_sanctum: 'realm_volcanic_forge',
  white_wolf_peak: 'realm_frozen_abyss',
  volcanic_frost_rift: 'realm_volcanic_forge',
  east_wing_storm_eyrie: 'realm_thunder_sanctum',
  giant_bear_totem_glade: 'realm_spirit_forest',
  sunken_moon_mirror: 'realm_abyssal_palace',
  mirage_bell_ruin: 'realm_star_desert',
  obsidian_sun_crater: 'realm_volcanic_forge',
  thousand_bell_grotto: 'realm_sword_pavilion',
  jade_reef_labyrinth: 'realm_abyssal_palace',
  emerald_serpent_cenote: 'realm_spirit_forest',
  dream_monolith_mesa: 'realm_star_desert',
});

const REALM_ELEMENT_FALLBACK = Object.freeze({
  gold: 'realm_jade_peak',
  jade: 'realm_immortal_isle',
  azure: 'realm_abyssal_palace',
  crimson: 'realm_volcanic_forge',
  violet: 'realm_nether_grotto',
});

export function realmArtCode(realm) {
  if (!realm) return 'realm_jade_peak';
  return REALM_ART_MAP[realm.code] ?? REALM_ELEMENT_FALLBACK[realm.element] ?? 'realm_jade_peak';
}

function realmRow(state, realm, celestial) {
  const isUnlocked = (state.cultivation?.realmTier ?? 0) >= realm.minRealmTier;
  const cooldown = cooldownDays(state, realm);
  const isOpen = isUnlocked && cooldown === 0;
  const isResonant = isUnlocked && resonates(realm, celestial);
  const tierName = realmTierName(realm);

  const commands = [];
  if (isOpen) {
    commands.push(
      { id: `delve:start:${realm.code}`, label: 'Thám hiểm', kind: isResonant ? 'Primary' : 'Secondary', isMain: true, requiresQuantity: false, hasPreview: true, cost: '3 tầng' },
      { id: `mystic:explore:${realm.code}`, label: 'Thám nhanh', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: `${Math.max(1, Math.ceil(realm.dangerLevel / 2))} ngày` }
    );
  }
  if (isUnlocked) {
    commands.push({ id: `mystic:meditate:${realm.code}`, label: 'Tĩnh tọa', kind: 'Secondary', requiresQuantity: false, hasPreview: true, cost: '1 ngày' });
  }

  return {
    key: `realm:${realm.code}`,
    cells: [
      realm.nameVi,
      realm.regionVi,
      isUnlocked ? tierName : `Cần ${tierName}`,
      cooldown > 0 ? `Mở lại sau ${cooldown} ngày` : '',
    ],
    commands,
    title: realm.nameVi,
    art: realmArtCode(realm),
    flag: isResonant ? { text: 'Cộng hưởng', tone: 'good' } : null,
    details: [
      { label: 'Tên cổ', value: realm.nameHan },
      { label: 'Kỳ bảo đặc hữu', value: realm.specialtyVi || '—' },
      { label: 'Thành tiếp giáp', value: findCity(realm.anchorCitadelId)?.nameVi ?? '—' },
      ...(isUnlocked ? [{ label: 'Thiên tượng', value: celestial.bonusSummaryVi }] : []),
      { label: 'Truyền thuyết', value: realm.loreVi || '' },
    ],
    rarityHint: realm.minRealmTier >= 4 ? 'legendary' : realm.minRealmTier >= 2 ? 'epic' : realm.minRealmTier === 1 ? 'rare' : 'uncommon',
    isMuted: !isUnlocked,
    focusRealmCode: realm.code,
    focusCityId: realm.anchorCitadelId,
    tags: [isOpen ? 'open' : isUnlocked ? 'cooldown' : 'locked'],
  };
}

const EXPEDITION_KINDS = new Set(['gate', 'delve', 'wild']);

/** The expedition left half done, if any: it blocks starting another, so it comes first with a way back in. */
function underwaySection(session, state) {
  const blood = bloodMetric(state);
  const cash = Math.max(0, Math.round(Number(session.loot?.cash) || 0));
  return {
    heading: 'Đang khám phá',
    columns: ['Chuyến đi', 'Tiến độ', 'Khí huyết', 'Tạm giữ'],
    rows: [{
      key: 'session:active',
      cells: [session.titleVi, session.subtitleVi, `${blood.label} ${blood.value}`, `Tạm giữ ${cash} linh thạch`],
      commands: [{ id: 'session:resume', label: 'Tiếp tục', kind: 'Primary', requiresQuantity: false, hasPreview: false, cost: null }],
      title: session.titleVi,
      flag: { text: 'Đang dở', tone: blood.tone === 'Danger' ? 'danger' : 'warn' },
      details: [],
      isMuted: false,
      tags: [session.kind === 'gate' ? 'gate' : 'open'],
    }],
    viewMode: 'DefaultTable',
  };
}

export function renderRealmsHub(state) {
  const tierIdx = state.cultivation?.realmTier ?? 0;
  const tier = CULTIVATION_TIERS.find((t) => t.tier === tierIdx) ?? CULTIVATION_TIERS[0];
  const canBreakthrough = tier.tier < 5 && (state.cultivation?.cultivationExp ?? 0) >= tier.expMax;
  const celestial = getCelestialPhenomenon(state.clock?.dayIndex ?? 0);
  const gatesSec = renderGatesSection(state);
  const gateCount = gatesSec.rows.length;
  const partySec = renderPartySection(state);
  const underway = EXPEDITION_KINDS.has(state.activeSession?.kind) ? state.activeSession : null;
  if (underway?.kind === 'gate') gatesSec.rows = gatesSec.rows.filter((row) => row.key !== `gate:${underway.gateId}`);

  const unlocked = MYSTIC_REALMS.filter((r) => r.minRealmTier <= tierIdx);
  const locked = MYSTIC_REALMS.filter((r) => r.minRealmTier > tierIdx);
  // Resonant places first, then the ones that ask for the highest realm: they give the most.
  const open = unlocked
    .filter((r) => cooldownDays(state, r) === 0)
    .sort((a, b) => Number(resonates(b, celestial)) - Number(resonates(a, celestial)) || b.minRealmTier - a.minRealmTier || b.dangerLevel - a.dangerLevel);
  const cooling = unlocked
    .filter((r) => cooldownDays(state, r) > 0)
    .sort((a, b) => cooldownDays(state, a) - cooldownDays(state, b));

  const toRow = (realm) => realmRow(state, realm, celestial);
  const columns = ['Huyền cảnh', 'Vùng đất', 'Cảnh giới', 'Thời hạn'];
  const lockedSections = CULTIVATION_TIERS
    .map((t) => ({ nameVi: t.nameVi, realms: locked.filter((r) => r.minRealmTier === t.tier) }))
    .filter((group) => group.realms.length > 0)
    .map((group, i) => ({
      heading: 'Chưa đủ cảnh giới',
      isHeadingHidden: i > 0,
      columns,
      rows: group.realms.map((r) => ({ ...toRow(r), isMore: true })),
      moreLabel: `Cần ${group.nameVi}`,
      isHiddenWhenEmpty: true,
      viewMode: 'DefaultTable',
    }));

  const resonantCount = open.filter((r) => resonates(r, celestial)).length;
  const skyNote = UNIVERSAL_PHENOMENA.has(celestial.code)
    ? 'mọi nơi cộng hưởng'
    : resonantCount > 0 ? `${resonantCount} nơi cộng hưởng` : '';
  const defaultChip = gatesSec.rows.length > 0 ? 'gate' : open.length > 0 ? 'open' : 'all';

  return {
    screenId: 'world.realms',
    defaultChip,
    layout: 'realm-atlas',
    title: 'Liệt Phùng & Huyền Cảnh',
    endlessTower: getEndlessTowerView(state),
    statusLine: [tier.nameVi, `${celestial.nameVi} còn ${celestial.daysRemaining} ngày`, skyNote].filter(Boolean).join(' · '),
    recommendation: '',
    isUnlocked: true,
    lockCondition: '',
    lockAdvice: '',
    filterChips: [
      { key: 'all', label: 'Tất cả' },
      { key: 'gate', label: `Liệt phùng (${gateCount})`, count: gateCount },
      { key: 'open', label: `Vào được (${open.length})`, count: open.length },
      { key: 'cooldown', label: `Đang hồi (${cooling.length})`, count: cooling.length },
      { key: 'locked', label: `Chưa tới (${locked.length})`, count: locked.length },
      { key: 'party', label: 'Người đi cùng', count: partySec.rows.length },
    ],
    metrics: [],
    alerts: [],
    commands: canBreakthrough
      ? [{ id: 'mystic:breakthrough', label: 'Đột phá cảnh giới', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: 'Tức thì' }]
      : [],
    sections: [
      ...(underway ? [underwaySection(underway, state)] : []),
      partySec,
      gatesSec,
      {
        heading: 'Vào được bây giờ',
        columns,
        rows: open.map((r, i) => ({ ...toRow(r), isMore: i >= MAX_OPEN_SHOWN })),
        moreLabel: 'Nơi khác vào được',
        emptyText: 'Mọi huyền cảnh hợp cảnh giới đều đang hồi, hãy chờ hoặc phong ấn liệt phùng.',
        viewMode: 'DefaultTable',
      },
      { heading: 'Đang hồi', columns, rows: cooling.map(toRow), isHiddenWhenEmpty: true, viewMode: 'DefaultTable' },
      ...lockedSections,
    ],
  };
}
