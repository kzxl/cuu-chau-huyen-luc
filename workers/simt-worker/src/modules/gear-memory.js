/**
 * What the player has put into each piece of gear: refinement grade, sockets, affixes, named blueprint,
 * combat uses, spirit branch, thunder tempering, and provenance.
 * Every other module reads these by slot, and a slot always describes the piece worn in it right now.
 * Taking a piece off files its values here under the item id; putting it on brings them back.
 *
 * Unworn pieces are kept per instance: `gearMemory.stowed[itemId]` is a stack of records, one per upgraded copy.
 * `gearMemory.items[itemId]` mirrors the top of that stack for older readers and old saves.
 * When copies leave the bag (salvage, deconstruct, sell), `purgeStowedGear` drops records so no upgrade outlives its copy.
 */
import { claimBagProvenance, retireProvenanceRecords, setLegendStatus } from './gear-provenance.js';

/** Re-exported so modules whose source must stay free of the provenance module path can record deeds. */
export { recordGearDeed } from './gear-provenance.js';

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
  { key: 'provenance', root: (p) => p.gearProvenance?.slots },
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
  provenance: ['gearProvenance', 'slots'],
};

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const hasValue = (value) => (Array.isArray(value) ? value.length > 0 : Boolean(value));

function memoryOf(player) {
  if (!isObject(player.gearMemory)) player.gearMemory = { natalItemId: null, items: {}, stowed: {} };
  const memory = player.gearMemory;
  if (!isObject(memory.items)) memory.items = {};
  if (!isObject(memory.stowed)) memory.stowed = {};
  // Old saves held one record per item id: lift each into a one-entry stack.
  for (const [itemId, record] of Object.entries(memory.items)) {
    if (!Array.isArray(memory.stowed[itemId]) && isObject(record)) memory.stowed[itemId] = [record];
  }
  for (const [itemId, stack] of Object.entries(memory.stowed)) {
    if (!Array.isArray(stack)) { delete memory.stowed[itemId]; continue; }
    const clean = stack.filter(isObject);
    if (clean.length === 0) delete memory.stowed[itemId];
    else memory.stowed[itemId] = clean;
  }
  syncAllItems(memory);
  const natal = Number(memory.natalItemId);
  memory.natalItemId = Number.isInteger(natal) && natal > 0 ? natal : null;
  return memory;
}

function syncItem(memory, key) {
  const stack = memory.stowed[key];
  if (Array.isArray(stack) && stack.length > 0) memory.items[key] = stack[stack.length - 1];
  else {
    delete memory.stowed[key];
    delete memory.items[key];
  }
}

function syncAllItems(memory) {
  const keys = new Set([...Object.keys(memory.items), ...Object.keys(memory.stowed)]);
  for (const key of keys) syncItem(memory, key);
}

const stackOf = (memory, itemId) => {
  const key = String(Number(itemId));
  if (!Array.isArray(memory.stowed[key])) memory.stowed[key] = [];
  return memory.stowed[key];
};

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
  if (player.artifacts?.natalSlot === slotKey) {
    memory.natalItemId = Number(itemId);
    player.artifacts.natalSlot = null;
    record.natal = true;
  }
  const key = String(Number(itemId));
  if (Object.keys(record).length > 0) {
    stackOf(memory, itemId).push(record);
    if (record.provenance?.instanceId) setLegendStatus(state, record.provenance.instanceId, 'bag');
  }
  syncItem(memory, key);
}

/**
 * Give the slot the values of the piece going into it: the top stowed copy when one exists,
 * else the most notable crafted provenance waiting in the bag (with its initial grade).
 */
export function restoreGear(state, slotKey, itemId) {
  const player = state.player;
  const memory = memoryOf(player);
  const key = String(Number(itemId));
  // The slot is empty when a piece goes in: any provenance still there belongs to no worn piece.
  if (isObject(player.gearProvenance?.slots)) delete player.gearProvenance.slots[slotKey];
  const stack = memory.stowed[key];
  const legacyNatal = !Array.isArray(stack) || !stack.some((r) => r.natal);
  const record = Array.isArray(stack) && stack.length > 0 ? stack.pop() : null;
  syncItem(memory, key);
  if (record) {
    for (const [storeKey, value] of Object.entries(record)) {
      const path = STORE_PATHS[storeKey];
      if (!path) continue;
      let root = player;
      for (const step of path) root = isObject(root[step]) ? root[step] : (root[step] = {});
      root[slotKey] = value;
    }
    if (record.provenance?.instanceId) setLegendStatus(state, record.provenance.instanceId, 'equipped', slotKey);
  } else {
    const crafted = claimBagProvenance(state, itemId);
    if (crafted) {
      player.gearProvenance.slots[slotKey] = crafted;
      const grade = Math.max(0, Math.trunc(Number(crafted.initialGrade) || 0));
      if (grade > 0) {
        if (!isObject(player.artifacts)) player.artifacts = {};
        if (!isObject(player.artifacts.grades)) player.artifacts.grades = {};
        player.artifacts.grades[slotKey] = grade;
      }
      setLegendStatus(state, crafted.instanceId, 'equipped', slotKey);
    }
  }
  if (memory.natalItemId === Number(itemId) && (record?.natal || legacyNatal)) {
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
    if (state.player.equipment?.[slot.key] != null) continue;
    // Provenance never predates this module for an empty slot; a leftover one (e.g. after rebirth) is stale.
    if (isObject(state.player.gearProvenance?.slots)) delete state.player.gearProvenance.slots[slot.key];
    stowGear(state, slot.key, slot.itemId);
  }
  return memory;
}

/** Refinement grade of the copy that equipping this item would bring back. */
export function stowedGrade(state, itemId) {
  const memory = state.player?.gearMemory;
  const stack = memory?.stowed?.[itemId];
  const top = Array.isArray(stack) && stack.length > 0 ? stack[stack.length - 1] : memory?.items?.[itemId];
  return Math.max(0, Math.trunc(Number(top?.grade) || 0));
}

/** The stowed records of this item, bottom to top (the top is restored next). */
export function getStowedRecords(state, itemId) {
  if (!state.player) return [];
  const memory = memoryOf(state.player);
  const stack = memory.stowed[String(Number(itemId))];
  return Array.isArray(stack) ? [...stack] : [];
}

const countOf = (value) => Math.max(0, Math.trunc(Number(value) || 0));

/**
 * Binh Lịch weight of a provenance record: devoured weapons, survived tribulations, crossed lives, scars and Lôi Văn.
 * Any of these makes a lifelong weapon, so it is never treated as a plain copy. Reads optional fields only (old saves).
 */
function chronicleScore(prov) {
  if (!isObject(prov)) return 0;
  return countOf(prov.tally?.devoured) * 25
    + countOf(prov.tally?.tribs) * 30
    + countOf(prov.lives) * 150
    + (Array.isArray(prov.scars) ? prov.scars.length : 0) * 10
    + countOf(prov.thunderScars) * 30;
}

/** How much a stowed record carries; zero means the copy is as plain as a fresh one. */
function upgradeScore(record) {
  if (!isObject(record)) return 0;
  const prov = record.provenance;
  return chronicleScore(prov)
    + (Number(record.grade) || 0) * 100
    + (Array.isArray(record.sockets) ? record.sockets.length : 0) * 20
    + (hasValue(record.affixes) ? 20 : 0)
    + (record.blueprint ? 15 : 0)
    + (record.fork ? 15 : 0)
    + (record.tempered ? 30 : 0)
    + (record.natal ? 200 : 0)
    + (prov?.masterSeal ? 50 : 0)
    + (Number(prov?.legendTier) || 0) * 40
    + (record.reforges ? 1 : 0)
    + (record.uses ? 1 : 0);
}

const isUpgraded = (record) => {
  if (!isObject(record)) return false;
  const prov = record.provenance;
  return (Number(record.grade) || 0) > 0
    || hasValue(record.sockets) || hasValue(record.affixes) || Boolean(record.blueprint) || Boolean(record.fork)
    || Boolean(record.tempered) || Boolean(record.natal) || Boolean(prov?.masterSeal) || (Number(prov?.legendTier) || 0) > 0
    || Boolean(prov?.customName) || chronicleScore(prov) > 0;
};

/** Exposed for tests and callers that rank stowed copies; same semantics as the internal helpers. */
export { isUpgraded as isUpgradedGearRecord, upgradeScore as gearUpgradeScore };

/** True when an unworn copy of this item carries upgrades or renown, so destroying it deserves a warning. */
export function hasUpgradedStowedGear(state, itemId) {
  return getStowedRecords(state, itemId).some(isUpgraded);
}

function isItemWornAsNatal(state, itemId) {
  const player = state.player;
  const slotKey = player?.artifacts?.natalSlot;
  return Boolean(slotKey) && Number(player?.equipment?.[slotKey]) === Number(itemId);
}

/**
 * Copies of this item left the bag. Drop stowed records so they never outlive the copies:
 * at zero remaining copies every record goes; otherwise excess records are dropped,
 * plainest first when `preferFresh`, most upgraded first otherwise (an explicit salvage of the upgraded copy).
 * Returns the dropped records.
 */
export function purgeStowedGear(state, itemId, remainingBagQty, { preferFresh = true } = {}) {
  if (!state.player) return [];
  const memory = memoryOf(state.player);
  const key = String(Number(itemId));
  const stack = Array.isArray(memory.stowed[key]) ? memory.stowed[key] : [];
  const remaining = Math.max(0, Math.trunc(Number(remainingBagQty) || 0));
  let dropped = [];
  if (remaining <= 0) {
    dropped = [...stack];
    delete memory.stowed[key];
  } else if (stack.length > remaining) {
    const order = stack.map((record, index) => ({ record, index, score: upgradeScore(record) }));
    order.sort((a, b) => (preferFresh ? a.score - b.score || a.index - b.index : b.score - a.score || b.index - a.index));
    const dropSet = new Set(order.slice(0, stack.length - remaining).map((entry) => entry.index));
    dropped = stack.filter((_, index) => dropSet.has(index));
    memory.stowed[key] = stack.filter((_, index) => !dropSet.has(index));
  }
  syncItem(memory, key);
  const natalDropped = remaining <= 0 || dropped.some((record) => record.natal);
  if (natalDropped && memory.natalItemId === Number(itemId) && !isItemWornAsNatal(state, itemId)) {
    memory.natalItemId = null;
  }
  retireProvenanceRecords(state, dropped.map((record) => record.provenance).filter(Boolean));
  return dropped;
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
