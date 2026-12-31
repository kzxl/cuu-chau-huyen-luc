/**
 * What the player has put into each piece of gear: refinement grade, sockets, affixes, named blueprint,
 * combat uses, spirit branch, and thunder tempering.
 * Every other module reads these by slot, and a slot always describes the piece worn in it right now.
 * Taking a piece off files its values here under the item id; putting it on brings them back.
 * Pure ES2022 module without imports, so any gear module can use it.
 */

/** The per-slot stores that belong to the worn piece. `root` finds the store without creating it. */
const SLOT_STORES = [
  { key: 'grade', root: (p) => p.artifacts?.grades, empty: () => 0 },
  { key: 'sockets', root: (p) => p.sockets, empty: () => [] },
  { key: 'affixes', root: (p) => p.workshop?.slotAffixes },
  { key: 'reforges', root: (p) => p.workshop?.reforgeCounts },
  { key: 'blueprint', root: (p) => p.craftEvo?.slotBlueprints },
  { key: 'uses', root: (p) => p.craftEvo?.slotUses },
  { key: 'fork', root: (p) => p.craftEvo?.slotForks },
  { key: 'tempered', root: (p) => p.flameTrib?.thunderTemperedSlots },
];

/** Where a missing parent store is created when a piece brings values back. */
const STORE_PATHS = {
  grade: ['artifacts', 'grades'],
  sockets: ['sockets'],
  affixes: ['workshop', 'slotAffixes'],
  reforges: ['workshop', 'reforgeCounts'],
  blueprint: ['craftEvo', 'slotBlueprints'],
  uses: ['craftEvo', 'slotUses'],
  fork: ['craftEvo', 'slotForks'],
  tempered: ['flameTrib', 'thunderTemperedSlots'],
};

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const hasValue = (value) => (Array.isArray(value) ? value.length > 0 : Boolean(value));

function memoryOf(player) {
  if (!isObject(player.gearMemory)) player.gearMemory = { natalItemId: null, items: {} };
  const memory = player.gearMemory;
  if (!isObject(memory.items)) memory.items = {};
  const natal = Number(memory.natalItemId);
  memory.natalItemId = Number.isInteger(natal) && natal > 0 ? natal : null;
  return memory;
}

/** Take the slot's values out of the live stores and file them under the piece leaving the slot. */
export function stowGear(state, slotKey, itemId) {
  const player = state.player;
  const memory = memoryOf(player);
  const record = {};
  for (const store of SLOT_STORES) {
    const root = store.root(player);
    if (!isObject(root)) continue;
    if (hasValue(root[slotKey])) record[store.key] = root[slotKey];
    if (store.empty) root[slotKey] = store.empty();
    else delete root[slotKey];
  }
  if (Object.keys(record).length > 0) memory.items[itemId] = record;
  else delete memory.items[itemId];
  if (player.artifacts?.natalSlot === slotKey) {
    memory.natalItemId = Number(itemId);
    player.artifacts.natalSlot = null;
  }
}

/** Give the slot the values of the piece going into it. */
export function restoreGear(state, slotKey, itemId) {
  const player = state.player;
  const memory = memoryOf(player);
  const record = memory.items[itemId];
  if (isObject(record)) {
    for (const [key, value] of Object.entries(record)) {
      const path = STORE_PATHS[key];
      if (!path) continue;
      let root = player;
      for (const step of path) root = isObject(root[step]) ? root[step] : (root[step] = {});
      root[slotKey] = value;
    }
    delete memory.items[itemId];
  }
  if (memory.natalItemId === Number(itemId)) {
    if (!isObject(player.artifacts)) player.artifacts = {};
    player.artifacts.natalSlot = slotKey;
  }
}

/**
 * Saves from before this module kept a slot's values while the slot was empty. Each slot took a single item then,
 * so they are filed under that item. Runs once per save.
 */
export function ensureGearMemory(state, slots) {
  if (isObject(state.player.gearMemory)) return memoryOf(state.player);
  const memory = memoryOf(state.player);
  for (const slot of slots) {
    if (state.player.equipment?.[slot.key] == null) stowGear(state, slot.key, slot.itemId);
  }
  return memory;
}

/** Refinement grade of a piece that is not being worn. */
export function stowedGrade(state, itemId) {
  return Math.max(0, Math.trunc(Number(state.player?.gearMemory?.items?.[itemId]?.grade) || 0));
}

/** The bonded treasure, worn or not. */
export function natalItemId(state) {
  const player = state.player;
  const slotKey = player?.artifacts?.natalSlot;
  const worn = slotKey ? Number(player.equipment?.[slotKey]) : 0;
  if (worn > 0) return worn;
  return Number(player?.gearMemory?.natalItemId) || null;
}

export function setNatalItem(state, itemId) {
  memoryOf(state.player).natalItemId = Number(itemId);
}
