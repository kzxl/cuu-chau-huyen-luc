import { ITEMS, RECIPES } from '../../modules/economy-data.js';
import { CULTIVATION_TIERS, FACTIONS } from '../../core/world-data.js';
import { EQUIP_SLOTS } from '../../modules/equipment.js';
import { ELEMENT_LABELS } from '../../core/elements.js';
import { LEGEND_TIERS, QUALITY_TIERS } from '../../modules/gear-provenance.js';
import { GUILDS } from '../../modules/guilds.js';
import { DAO_PATHS } from '../../modules/character-data.js';

const words = (code) => String(code).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const keyed = (rows, key, value) => Object.fromEntries(rows.map((row) => [row[key], value(row)]));
const tiers = { unknown: 'Nameless', notable: 'Notable', renowned: 'Continent-Renowned', divine: 'Peerless Divine Arms' };
const qualities = { standard: 'Ordinary', fine: 'Fine', masterwork: 'Masterwork', legendary: 'Legendary' };
const realmNames = ['Mortal', 'Qi Refining', 'Foundation Establishment', 'Golden Core', 'Nascent Soul', 'Spirit Transformation'];
export const CATALOG = {
  items: keyed(ITEMS, 'code', (x) => ({ name: words(x.code), category: x.category })),
  recipes: keyed(RECIPES, 'code', (x) => ({ name: words(x.code) })),
  realms: keyed(CULTIVATION_TIERS, 'tier', (x) => ({ name: realmNames[x.tier] || words(x.code || x.nameVi) })),
  elements: Object.fromEntries(Object.entries(ELEMENT_LABELS.en).map(([code, name]) => [code, { name }])),
  slots: keyed(EQUIP_SLOTS, 'key', (x) => ({ name: words(x.key) })),
  legendTiers: keyed(LEGEND_TIERS, 'code', (x) => ({ name: tiers[x.code] || words(x.code) })),
  qualityTiers: keyed(Object.values(QUALITY_TIERS), 'code', (x) => ({ name: qualities[x.code] || words(x.code) })),
  guilds: keyed(GUILDS, 'code', (x) => ({ name: words(x.code), role: words(x.code) })),
  daoPaths: keyed(DAO_PATHS, 'code', (x) => ({ name: `${words(x.code)} Cultivator`, title: words(x.code) })),
  factions: keyed(FACTIONS, 'id', (x) => ({ name: words(x.code || x.nameVi || x.id) })),
};
