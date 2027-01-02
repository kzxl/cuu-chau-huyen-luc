import { CATEGORY_VI, ITEMS, RARITY_VI, RECIPES } from '../../modules/economy-data.js';
import { CITIES, CONTINENTS, CULTIVATION_TIERS, FACTIONS, MYSTIC_REALMS, WONDERS } from '../../core/world-data.js';
import { EQUIP_SLOTS } from '../../modules/equipment.js';
import { ELEMENT_LABELS } from '../../core/elements.js';
import { LEGEND_TIERS, QUALITY_TIERS } from '../../modules/gear-provenance.js';
import { GUILDS } from '../../modules/guilds.js';
import { DAO_PATHS, REPUTATION_TIERS } from '../../modules/character-data.js';

const keyed = (rows, key, value) => Object.fromEntries(rows.map((row) => [row[key], value(row)]));
export const CATALOG = {
  items: keyed(ITEMS, 'code', (x) => ({ name: x.nameVi || x.code, category: x.category })),
  recipes: keyed(RECIPES, 'code', (x) => ({ name: x.nameVi || x.code })),
  realms: keyed(CULTIVATION_TIERS, 'tier', (x) => ({ name: x.nameVi || `Bậc ${x.tier}` })),
  elements: Object.fromEntries(Object.entries(ELEMENT_LABELS.vi).map(([code, name]) => [code, { name }])),
  slots: keyed(EQUIP_SLOTS, 'key', (x) => ({ name: x.label })),
  legendTiers: keyed(LEGEND_TIERS, 'code', (x) => ({ name: x.nameVi })),
  qualityTiers: keyed(Object.values(QUALITY_TIERS), 'code', (x) => ({ name: x.nameVi })),
  guilds: keyed(GUILDS, 'code', (x) => ({ name: x.nameVi, role: x.roleVi || x.nameVi })),
  daoPaths: keyed(DAO_PATHS, 'code', (x) => ({ name: x.nameVi, title: x.titleVi })),
  factions: keyed(FACTIONS, 'id', (x) => ({ name: x.nameVi || x.name || String(x.id) })),
  cities: keyed(CITIES, 'id', (x) => ({ name: x.nameVi || x.code, region: x.regionVi || '' })),
  continents: keyed(CONTINENTS, 'code', (x) => ({ name: x.nameVi })),
  mysticRealms: keyed(MYSTIC_REALMS, 'code', (x) => ({ name: x.nameVi })),
  wonders: keyed(WONDERS, 'code', (x) => ({ name: x.nameVi })),
  reputations: keyed(REPUTATION_TIERS, 'tier', (x) => ({ name: x.titleVi })),
  rarities: Object.fromEntries(Object.entries(RARITY_VI).map(([code, name]) => [code, { name }])),
  categories: Object.fromEntries(Object.entries(CATEGORY_VI).map(([code, name]) => [code, { name }])),
  seasons: { spring: { name: 'Xuân' }, summer: { name: 'Hạ' }, autumn: { name: 'Thu' }, winter: { name: 'Đông' } },
  subStages: { early: { name: 'Sơ Kỳ' }, mid: { name: 'Trung Kỳ' }, late: { name: 'Hậu Kỳ' }, peak: { name: 'Viên Mãn' } },
};
