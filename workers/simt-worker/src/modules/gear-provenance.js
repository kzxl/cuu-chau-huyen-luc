/**
 * Gear provenance and the Thần Binh Phổ (Hall of Renowned Weapons).
 * Port of the C# equipment provenance & legends mechanics (instance id, LOT code, grandmaster seal,
 * combat feats) for the Xuanhuan worker.
 *
 * State lives under `state.player.gearProvenance`:
 * - `seq`: monotonic counter for instance ids and LOT codes.
 * - `slots[slotKey]`: provenance of the piece worn in that slot right now (travels with the piece through gear-memory).
 * - `bagQueue[itemId]`: crafted provenance owned in the bag and not yet worn.
 * - `legends`: persistent hall of renowned or master-sealed pieces, keyed by `instanceId`.
 *
 * Pure ES2022. Imports only core utilities and item data, so every gear module can use it without cycles.
 */
import { logChronicle } from '../core/state-utils.js';
import { findCity } from '../core/world-data.js';
import { findItem } from './economy-data.js';
import {
  buildChronicleView, chronicleCombatDelta, displayName, ensureChronicleFields, evaluateMilestones,
  PROVENANCE_COMBAT_CAP, pushUpgradeLog, recordWeaponSmith, repairWeaponScar,
} from './weapon-chronicle.js';

export { displayName, PROVENANCE_COMBAT_CAP };

export const LEGENDS_CAP = 60;
export const NPC_ARTIFACT_CAP = 24;
export const MAX_NPC_TIER3_LEGENDS = 3;
export const HISTORY_CAP = 12;
const UPGRADE_DEED_TYPES = new Set(['refine', 'devour', 'repair', 'bond', 'inscribe', 'blueprint', 'fork', 'runeword', 'tribulation', 'realm_breakthrough']);
export const ANONYMOUS_MAKER_VI = 'Vô Danh Cổ Tượng';

export const QUALITY_TIERS = {
  standard: { code: 'standard', nameVi: 'Phàm Chế', fame: 0 },
  fine: { code: 'fine', nameVi: 'Tinh Chế', fame: 10 },
  masterwork: { code: 'masterwork', nameVi: 'Tuyệt Phẩm', fame: 25 },
  legendary: { code: 'legendary', nameVi: 'Thần Chế', fame: 40 },
};

export const MASTER_SEAL_FAME = 30;

export const LEGEND_TIERS = [
  { tier: 0, code: 'unknown', nameVi: 'Vô Danh', minFame: 0, combatBonus: 0, daoHeartBonus: 0, maxQiBonus: 0, resaleBonus: 0 },
  { tier: 1, code: 'notable', nameVi: 'Tiểu Hữu Danh Khí', minFame: 30, combatBonus: 2, daoHeartBonus: 0, maxQiBonus: 0, resaleBonus: 0.15 },
  { tier: 2, code: 'renowned', nameVi: 'Lưu Danh Châu Lục', minFame: 60, combatBonus: 5, daoHeartBonus: 2, maxQiBonus: 5, resaleBonus: 0.35 },
  { tier: 3, code: 'divine', nameVi: 'Thiên Hạ Thần Binh', minFame: 100, combatBonus: 10, daoHeartBonus: 5, maxQiBonus: 12, resaleBonus: 0.6 },
];

/** Player fame awarded the first time a piece reaches tier 2 / tier 3. */
const TIER_FAME_REWARD = { 2: 15, 3: 35 };
const MASTER_SEAL_COMBAT = 3;
const RESALE_MIN = 1;
const RESALE_MAX = 2.2;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const dayNow = (state) => Math.max(0, Math.trunc(num(state.clock?.dayIndex)));

export function ensureProvenanceState(state) {
  if (!state.player) state.player = {};
  if (!isObject(state.player.gearProvenance)) state.player.gearProvenance = {};
  const gp = state.player.gearProvenance;
  gp.seq = Math.max(0, Math.trunc(num(gp.seq)));
  if (!isObject(gp.slots)) gp.slots = {};
  if (!isObject(gp.bagQueue)) gp.bagQueue = {};
  if (!Array.isArray(gp.legends)) gp.legends = [];
  if (!Array.isArray(gp.npcWielded)) gp.npcWielded = [];
  return gp;
}

export function getLegendTier(fameScore) {
  const fame = num(fameScore);
  let found = LEGEND_TIERS[0];
  for (const tier of LEGEND_TIERS) if (fame >= tier.minFame) found = tier;
  return { ...found };
}

function itemName(itemId) {
  return findItem(itemId)?.nameVi ?? `Vật phẩm #${itemId}`;
}

/** Year and month for the LOT code: from the clock when present, else derived from a 360-day year. */
function clockYearMonth(state) {
  const clock = state.clock ?? {};
  if (Number.isInteger(clock.year) && Number.isInteger(clock.month)) return { year: clock.year, month: clock.month };
  const day = dayNow(state);
  return { year: Math.floor(day / 360) + 1, month: Math.floor((day % 360) / 30) + 1 };
}

function nextIds(state, cityId) {
  const gp = ensureProvenanceState(state);
  gp.seq += 1;
  const { year, month } = clockYearMonth(state);
  const seq = gp.seq;
  return {
    instanceId: `eq_${seq}`,
    lotCode: `KHI-N${year}T${String(month).padStart(2, '0')}-C${cityId ?? 0}-${String(seq).padStart(4, '0')}`,
  };
}

function pushHistory(record, entry) {
  if (!Array.isArray(record.history)) record.history = [];
  record.history.push(entry);
  if (record.history.length > HISTORY_CAP) {
    // Keep the origin entry (forged / acquired) and the latest deeds.
    const [origin, ...rest] = record.history;
    record.history = [origin, ...rest.slice(rest.length - (HISTORY_CAP - 1))];
  }
}

/** Evolved display name of a provenance record (epithet + grade prefix + item name or 「customName」). */
export function getRecordDisplayName(record, grade = 0) {
  return isObject(record) ? displayName(record, grade, itemName(record.itemId)) : '';
}

/** Grade shown for a record: the live slot grade when worn, else the grade it was forged with. */
function gradeOf(state, record, slotKey) {
  const live = slotKey ? num(state?.player?.artifacts?.grades?.[slotKey]) : 0;
  return Math.max(0, Math.trunc(live || num(record?.initialGrade)));
}

function legendEntryOf(record, status, slotKey = null, grade = 0) {
  const chronicle = buildChronicleView(record, grade, itemName(record.itemId));
  return {
    instanceId: record.instanceId,
    itemId: record.itemId,
    itemNameVi: itemName(record.itemId),
    customName: record.customName ?? null,
    lotCode: record.lotCode,
    creatorId: record.creatorId,
    creatorName: record.creatorName,
    masterSeal: Boolean(record.masterSeal),
    masterSealLabel: record.masterSealLabel ?? null,
    qualityCode: record.qualityCode,
    qualityNameVi: record.qualityNameVi,
    forgedCityName: record.forgedCityName ?? null,
    forgedDayIndex: record.forgedDayIndex,
    flameNameVi: record.flameNameVi ?? null,
    fameScore: record.fameScore,
    killCount: record.killCount,
    battleCount: record.battleCount,
    legendTier: record.legendTier,
    status,
    slotKey,
    history: (record.history ?? []).slice(-4).map((h) => ({ ...h })),
    upgradeLog: (Array.isArray(record.upgradeLog) ? record.upgradeLog : []).map((entry) => ({ day: entry.day, kind: entry.kind, text: entry.text })),
    tally: chronicle.tally,
    milestones: chronicle.milestones,
    scars: chronicle.scars,
    thunderScars: chronicle.thunderScars,
    smiths: chronicle.smiths,
    kiUan: chronicle.kiUan,
    lives: chronicle.lives,
    titleVi: chronicle.titleVi,
    displayNameVi: chronicle.displayNameVi,
  };
}

const qualifiesForLegends = (record) => Boolean(record?.masterSeal) || num(record?.fameScore) >= LEGEND_TIERS[2].minFame;

function trimLegends(gp) {
  while (gp.legends.length > LEGENDS_CAP) {
    // Drop retired entries first, then the least famous.
    let worst = 0;
    for (let i = 1; i < gp.legends.length; i += 1) {
      const a = gp.legends[i];
      const b = gp.legends[worst];
      const aRetired = a.status === 'retired' ? 1 : 0;
      const bRetired = b.status === 'retired' ? 1 : 0;
      if (aRetired > bRetired || (aRetired === bRetired && num(a.fameScore) < num(b.fameScore))) worst = i;
    }
    gp.legends.splice(worst, 1);
  }
}

/** Insert or refresh the hall entry for a record. Only qualifying records are newly added. */
function syncLegend(state, record, status, slotKey = null) {
  if (!record?.instanceId) return null;
  const gp = ensureProvenanceState(state);
  const index = gp.legends.findIndex((entry) => entry.instanceId === record.instanceId);
  if (index < 0 && !qualifiesForLegends(record)) return null;
  const entry = legendEntryOf(record, status, slotKey, gradeOf(state, record, slotKey));
  if (index >= 0) gp.legends[index] = entry;
  else gp.legends.push(entry);
  trimLegends(gp);
  return entry;
}

/** Update only the status (and slot) of a hall entry, when it exists. */
export function setLegendStatus(state, instanceId, status, slotKey = null) {
  if (!instanceId) return null;
  const gp = ensureProvenanceState(state);
  const entry = gp.legends.find((e) => e.instanceId === instanceId);
  if (!entry) return null;
  entry.status = status;
  entry.slotKey = status === 'equipped' ? slotKey : null;
  return entry;
}

/** Mark records that left the player for good as retired in the hall. */
export function retireProvenanceRecords(state, records) {
  for (const record of records ?? []) if (record?.instanceId) setLegendStatus(state, record.instanceId, 'retired');
}

export function transferProvenanceToNpc(state, record, { npcId, npcNameVi } = {}) {
  if (!record?.instanceId) return null;
  const gp = ensureProvenanceState(state);
  record.status = 'wielded'; record.wielderNpcId = npcId; record.wielderNameVi = npcNameVi;
  pushHistory(record, { dayIndex: dayNow(state), kind: 'gift', summary: `Trao tặng cho ${npcNameVi}` });
  const entry = syncLegend(state, record, 'wielded');
  if (entry) { entry.wielderNpcId = npcId; entry.wielderNameVi = npcNameVi; }
  gp.npcWielded = gp.npcWielded.filter(x => x.instanceId !== record.instanceId);
  gp.npcWielded.push({ instanceId: record.instanceId, npcId, npcNameVi });
  if (gp.npcWielded.length > 12) gp.npcWielded.splice(0, gp.npcWielded.length - 12);
  return entry;
}

export function getNpcWieldedCombatBonus(state, npcId) {
  const gp = ensureProvenanceState(state);
  const held = gp.npcWielded.find(x => Number(x.npcId) === Number(npcId));
  const entry = held && gp.legends.find(x => x.instanceId === held.instanceId);
  return entry ? getLegendTier(entry.fameScore).combatBonus : 0;
}

export function recordNpcWieldedDeed(state, npcId, { summary = '', fameDelta = 0 } = {}) {
  const gp = ensureProvenanceState(state), held = gp.npcWielded.find(x => Number(x.npcId) === Number(npcId));
  const entry = held && gp.legends.find(x => x.instanceId === held.instanceId); if (!entry) return null;
  const before = getLegendTier(entry.fameScore).tier;
  entry.fameScore = num(entry.fameScore) + num(fameDelta); entry.legendTier = getLegendTier(entry.fameScore).tier;
  pushHistory(entry, { dayIndex: dayNow(state), kind: 'npc_deed', summary });
  const reward = entry.legendTier > before ? Math.floor((TIER_FAME_REWARD[entry.legendTier] ?? 0) / 2) : 0;
  if (reward && (entry.creatorId == null || entry.creatorId === 'player')) { state.player.fame = Math.min(99999, num(state.player.fame) + reward); logChronicle(state, `Thần Binh Phổ · ${getLegendTier(entry.fameScore).nameVi}`, `${entry.itemNameVi} vang danh qua chiến tích của ${held.npcNameVi}. Danh vọng người rèn +${reward}.`); }
  return entry;
}

export function getNpcArtifacts(state) {
  return Array.isArray(state?.worldSim?.npcArtifacts) ? state.worldSim.npcArtifacts : [];
}

function trimNpcArtifacts(state) {
  const artifacts = getNpcArtifacts(state);
  while (artifacts.length > NPC_ARTIFACT_CAP) {
    let worst = 0;
    for (let i = 1; i < artifacts.length; i += 1) {
      const a = artifacts[i], b = artifacts[worst];
      const rankA = [a.st === 'lost' ? 0 : 1, num(a.f), num(a.d)];
      const rankB = [b.st === 'lost' ? 0 : 1, num(b.f), num(b.d)];
      if (rankA[0] < rankB[0] || (rankA[0] === rankB[0] && (rankA[1] < rankB[1] || (rankA[1] === rankB[1] && rankA[2] < rankB[2])))) worst = i;
    }
    artifacts.splice(worst, 1);
  }
}

export function registerNpcForgedArtifact(state, { npcId, npcNameVi, itemId, qualityCode = 'fine', masterSeal = false, cityId = null, dayIndex = null } = {}) {
  state.worldSim ??= {};
  state.worldSim.npcArtifacts ??= [];
  const ids = nextIds(state, cityId);
  const quality = QUALITY_TIERS[qualityCode] ?? QUALITY_TIERS.standard;
  let fame = quality.fame + (masterSeal ? MASTER_SEAL_FAME : 0);
  if (fame >= 100 && getNpcArtifacts(state).filter(x => x.st !== 'lost' && num(x.f) >= 100).length >= MAX_NPC_TIER3_LEGENDS) fame = 99;
  const name = String(npcNameVi || 'Danh sư');
  const entry = { i: ids.instanceId, l: ids.lotCode, t: Number(itemId), q: quality.code, s: masterSeal ? 1 : 0, m: Number(npcId), mn: name, w: Number(npcId), wn: name, f: fame, c: cityId, d: dayIndex == null ? dayNow(state) : Number(dayIndex), st: 'wielded' };
  state.worldSim.npcArtifacts.push(entry);
  trimNpcArtifacts(state);
  return entry;
}

export function recordNpcArtifactDeed(state, instanceId, { fameDelta = 0, wielderNpcId = null, wielderNameVi = null, dayIndex = null } = {}) {
  const entry = getNpcArtifacts(state).find(x => x.i === instanceId);
  if (!entry) return null;
  const beforeTier = getLegendTier(entry.f).tier;
  let fame = Math.max(0, num(entry.f) + num(fameDelta));
  if (fame >= 100 && num(entry.f) < 100 && getNpcArtifacts(state).filter(x => x !== entry && x.st !== 'lost' && num(x.f) >= 100).length >= MAX_NPC_TIER3_LEGENDS) fame = 99;
  entry.f = fame;
  if (wielderNpcId != null) entry.w = Number(wielderNpcId);
  if (wielderNameVi != null) entry.wn = String(wielderNameVi);
  if (dayIndex != null) entry.d = Number(dayIndex);
  return { entry, beforeTier, afterTier: getLegendTier(entry.f).tier };
}

export function projectNpcArtifact(entry) {
  if (!entry) return null;
  const quality = QUALITY_TIERS[entry.q] ?? QUALITY_TIERS.standard;
  const maker = entry.mn ?? 'Danh sư';
  return { instanceId: entry.i, creatorId: `npc:${entry.m}`, creatorName: maker, makerType: 'npc', lotCode: entry.l, itemId: entry.t, itemNameVi: itemName(entry.t), qualityCode: quality.code, qualityNameVi: quality.nameVi, masterSeal: Boolean(entry.s), masterSealLabel: entry.s ? `「${maker} · Tông Sư Ấn」` : null, wielderNpcId: entry.w, wielderNameVi: entry.wn, forgedCityId: entry.c, forgedCityName: entry.c != null ? findCity(entry.c)?.nameVi ?? null : null, forgedDayIndex: entry.d, fameScore: num(entry.f), legendTier: getLegendTier(entry.f).tier, status: entry.st, killCount: 0, battleCount: 0, history: [] };
}

function createRecord(state, fields) {
  const cityId = fields.cityId ?? state.player?.currentCityId ?? null;
  const ids = nextIds(state, cityId);
  const quality = QUALITY_TIERS[fields.qualityCode] ?? QUALITY_TIERS.standard;
  const masterSeal = Boolean(fields.masterSeal);
  const fameScore = quality.fame + (masterSeal ? MASTER_SEAL_FAME : 0);
  const record = {
    instanceId: ids.instanceId,
    itemId: Number(fields.itemId),
    lotCode: ids.lotCode,
    creatorId: fields.creatorId,
    creatorName: fields.creatorName,
    masterSeal,
    masterSealLabel: masterSeal ? `「${fields.creatorName} · Tông Sư Ấn」` : null,
    qualityCode: quality.code,
    qualityNameVi: quality.nameVi,
    forgedCityId: cityId,
    forgedCityName: fields.cityName ?? (cityId != null ? findCity(cityId)?.nameVi ?? null : null),
    forgedDayIndex: dayNow(state),
    flameNameVi: fields.flameNameVi ?? null,
    customName: null,
    fameScore,
    killCount: 0,
    battleCount: 0,
    legendTier: getLegendTier(fameScore).tier,
    initialGrade: Math.max(0, Math.trunc(num(fields.initialGrade))),
    history: [],
  };
  pushHistory(record, { day: record.forgedDayIndex, kind: fields.originKind, text: fields.originText });
  return record;
}

/**
 * A piece forged by the player. Goes into the bag queue until first worn.
 * The master seal is granted at forge tier >= 3, forger guild rank >= 3, or a masterwork forged with a Heavenly Flame.
 */
export function registerCraftedProvenance(state, {
  itemId, qualityCode = 'standard', masterSeal = false, forgeTier = 0, guildRank = 0,
  flameNameVi = null, cityId = null, cityName = null, makerName = null, initialGrade = 0,
} = {}) {
  const gp = ensureProvenanceState(state);
  const sealed = Boolean(masterSeal)
    || num(forgeTier) >= 3
    || num(guildRank) >= 3
    || (qualityCode === 'masterwork' && Boolean(flameNameVi));
  const creatorName = String(makerName || state.player?.name || 'Lữ Khách');
  const resolvedCityId = cityId ?? state.player?.currentCityId ?? null;
  const resolvedCityName = cityName ?? (resolvedCityId != null ? findCity(resolvedCityId)?.nameVi ?? null : null);
  const quality = QUALITY_TIERS[qualityCode] ?? QUALITY_TIERS.standard;
  const flameVi = flameNameVi ? `, dẫn ${flameNameVi} nhập lò` : '';
  const record = createRecord(state, {
    itemId, qualityCode: quality.code, masterSeal: sealed, creatorId: 'player', creatorName,
    cityId: resolvedCityId, cityName: resolvedCityName, flameNameVi, initialGrade,
    originKind: 'forged',
    originText: `${creatorName} rèn ${itemName(itemId)} (${quality.nameVi})${resolvedCityName ? ` tại ${resolvedCityName}` : ''}${flameVi}.`,
  });
  const key = String(record.itemId);
  if (!Array.isArray(gp.bagQueue[key])) gp.bagQueue[key] = [];
  gp.bagQueue[key].push(record);
  gp.bagQueue[key].sort((a, b) => num(b.fameScore) - num(a.fameScore));
  syncLegend(state, record, 'bag');
  return record;
}

/** Take the most notable crafted record for this item out of the bag queue. */
export function claimBagProvenance(state, itemId) {
  const gp = ensureProvenanceState(state);
  const key = String(Number(itemId));
  const queue = gp.bagQueue[key];
  if (!Array.isArray(queue) || queue.length === 0) return null;
  const record = queue.shift();
  if (queue.length === 0) delete gp.bagQueue[key];
  return record ?? null;
}

export function getSlotProvenance(state, slotKey) {
  const record = state.player?.gearProvenance?.slots?.[slotKey];
  return isObject(record) ? record : null;
}

/** Every worn piece gets a provenance record: crafted from the bag queue when one exists, else a baseline. */
export function ensureSlotProvenance(state, slotKey, itemId) {
  const id = Number(itemId);
  if (!slotKey || !Number.isInteger(id) || id <= 0) return null;
  const gp = ensureProvenanceState(state);
  let record = getSlotProvenance(state, slotKey);
  if (!record || Number(record.itemId) !== id) {
    record = claimBagProvenance(state, id);
    if (record) {
      const grade = Math.max(0, Math.trunc(num(record.initialGrade)));
      if (grade > 0) {
        if (!isObject(state.player.artifacts)) state.player.artifacts = {};
        if (!isObject(state.player.artifacts.grades)) state.player.artifacts.grades = {};
        if (!num(state.player.artifacts.grades[slotKey])) state.player.artifacts.grades[slotKey] = grade;
      }
    } else {
      const cityId = state.player?.currentCityId ?? null;
      const cityName = cityId != null ? findCity(cityId)?.nameVi ?? null : null;
      record = createRecord(state, {
        itemId: id, qualityCode: 'standard', masterSeal: false, creatorId: 'world', creatorName: ANONYMOUS_MAKER_VI,
        cityId, cityName, originKind: 'acquired',
        originText: `Thu được ${itemName(id)}${cityName ? ` tại ${cityName}` : ''}, xuất xứ từ ${ANONYMOUS_MAKER_VI}.`,
      });
    }
    gp.slots[slotKey] = record;
  }
  syncLegend(state, record, 'equipped', slotKey);
  setLegendStatus(state, record.instanceId, 'equipped', slotKey);
  return record;
}

/** Map a deed's `type`/`kind` and flags onto the Binh Lịch tally of the record. */
function applyDeedTally(record, deed, type) {
  ensureChronicleFields(record);
  const tally = record.tally;
  const isBoss = type === 'boss_kill' || Boolean(deed.isBoss);
  if (isBoss) tally.bossKills += 1;
  if (isBoss || type === 'elite_kill' || Boolean(deed.isElite)) tally.eliteKills += 1;
  if (type === 'tribulation') tally.tribs += 1;
  if (type === 'near_death' || type === 'last_stand' || Boolean(deed.nearDeath) || Boolean(deed.lastStand)) tally.nearDeath += 1;
  if (type === 'realm_breakthrough') tally.realms += 1;
  if (type === 'devour') {
    tally.devoured += 1;
    record.kiUan += Math.max(0, Math.trunc(num(deed.kiUanDelta)));
  }
  if (type === 'runeword') tally.runewords += 1;
  if (type === 'repair' && !repairWeaponScar(record, deed.smithName)) {
    // No scar to mend: still a reforge by a smith, so it joins the lineage.
    tally.repairs += 1;
    recordWeaponSmith(record, deed.smithName);
  }
}

/**
 * Record a deed of the worn piece. Crossing tier 2 or 3 is written to the chronicle and rewards player fame.
 * `type` (falls back to `kind`) and the flags `isBoss` / `isElite` / `nearDeath` / `lastStand` feed the Binh Lịch tally;
 * every newly unlocked milestone is written to the chronicle once.
 */
export function recordGearDeed(state, slotKey, deed = {}) {
  const { kind = 'deed', summary = '', fameDelta = 0, killDelta = 0, battleDelta = 0, opponentName = null } = deed ?? {};
  const worn = Number(state.player?.equipment?.[slotKey]);
  let record = getSlotProvenance(state, slotKey);
  if (worn > 0 && (!record || Number(record.itemId) !== worn)) record = ensureSlotProvenance(state, slotKey, worn);
  if (!record) return { record: null, crossedTier: false, newTier: 0, unlockedMilestones: [] };
  const before = num(record.legendTier);
  record.fameScore = Math.max(0, Math.round(num(record.fameScore) + num(fameDelta)));
  record.killCount = Math.max(0, Math.trunc(num(record.killCount) + num(killDelta)));
  record.battleCount = Math.max(0, Math.trunc(num(record.battleCount) + num(battleDelta)));
  const text = opponentName ? `${summary} (đối thủ: ${opponentName})` : String(summary || kind);
  pushHistory(record, { day: dayNow(state), kind: String(kind), text });
  const deedType = String(deed?.type ?? kind);
  const upgradeText = deed?.titleVi || deed?.text;
  if (UPGRADE_DEED_TYPES.has(deedType) && upgradeText) {
    pushUpgradeLog(record, { day: dayNow(state), kind: deedType, text: upgradeText });
  }
  applyDeedTally(record, deed ?? {}, deedType);
  const unlockedMilestones = evaluateMilestones(record, state.clock?.dayIndex ?? 0);
  const name = record.customName ? `${record.customName} (${itemName(record.itemId)})` : itemName(record.itemId);
  for (const milestone of unlockedMilestones) {
    logChronicle(state, `Binh Lịch · ${milestone.nameVi}`, `${name} [${record.lotCode}] khắc thêm dấu tích ${milestone.nameVi}.`);
  }
  const newTier = getLegendTier(record.fameScore).tier;
  record.legendTier = newTier;
  const crossedTier = newTier > before && newTier >= 2;
  if (crossedTier) {
    const tierDef = LEGEND_TIERS[newTier];
    const reward = (newTier >= 2 && before < 2 ? TIER_FAME_REWARD[2] : 0) + (newTier >= 3 && before < 3 ? TIER_FAME_REWARD[3] : 0);
    if (state.player) state.player.fame = Math.min(99999, num(state.player.fame) + reward);
    logChronicle(state, `Thần Binh Phổ · ${tierDef.nameVi}`, `${name} [${record.lotCode}] vang danh thành ${tierDef.nameVi} (danh vọng khí ${record.fameScore}). Chủ nhân được thêm ${reward} danh vọng.`);
  }
  syncLegend(state, record, 'equipped', slotKey);
  return { record, crossedTier, newTier, unlockedMilestones };
}

/** Record an upgrade entry on the currently worn item's provenance without changing combat or fame counters. */
export function recordUpgradeLog(state, slotKey, { kind = 'upgrade', text = '' } = {}) {
  if (!slotKey) return null;
  const worn = Number(state?.player?.equipment?.[slotKey]);
  if (!(worn > 0)) return null;
  const record = ensureSlotProvenance(state, slotKey, worn);
  return pushUpgradeLog(record, { day: state?.clock?.dayIndex ?? 0, kind, text });
}

const NAME_MIN = 2;
const NAME_MAX = 28;

function sanitizeName(rawName) {
  return String(rawName ?? '')
    .replace(/[\u0000-\u001f\u007f<>"'`\\{}[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Khắc Danh Thần Binh: name a worn piece that has earned it (grade >= 1, master seal, or fame >= 30). */
export function inscribeWeaponName(state, slotKey, rawName) {
  const worn = Number(state.player?.equipment?.[slotKey]);
  if (!(worn > 0)) return { ok: false, code: 'inscribe.slot_empty', message: 'Ô này chưa trang bị gì để khắc danh.' };
  const record = ensureSlotProvenance(state, slotKey, worn);
  const grade = num(state.player?.artifacts?.grades?.[slotKey]);
  if (!(grade >= 1 || record.masterSeal || num(record.fameScore) >= LEGEND_TIERS[1].minFame)) {
    return { ok: false, code: 'inscribe.unworthy', message: 'Khí này chưa đủ uy danh để khắc tên (cần tế luyện, Ấn Ký Tông Sư hoặc danh vọng khí ≥ 30).' };
  }
  const name = sanitizeName(rawName);
  if (name.length < NAME_MIN || name.length > NAME_MAX) {
    return { ok: false, code: 'inscribe.name', message: `Tên khắc phải dài ${NAME_MIN}–${NAME_MAX} ký tự.` };
  }
  const previous = record.customName;
  record.customName = name;
  recordGearDeed(state, slotKey, { kind: 'inscribe', summary: previous ? `Khắc lại danh: ${previous} → ${name}` : `Khắc danh: ${name}` });
  syncLegend(state, record, 'equipped', slotKey);
  return { ok: true, record, message: `Đã khắc danh 「${name}」 lên ${itemName(record.itemId)}.`, daysAdvanced: 0 };
}

/**
 * Bonuses from every worn piece whose provenance still matches the worn item.
 * Combat includes Binh Lịch scars (-2) / Lôi Văn (+3) and is hard-capped at `PROVENANCE_COMBAT_CAP`.
 */
export function computeProvenanceBonuses(state) {
  const result = { combat: 0, daoHeart: 0, maxQi: 0, renownedCount: 0, masterSealedCount: 0 };
  const slots = state.player?.gearProvenance?.slots;
  if (!isObject(slots)) return result;
  for (const [slotKey, record] of Object.entries(slots)) {
    if (!isObject(record)) continue;
    if (Number(state.player?.equipment?.[slotKey]) !== Number(record.itemId)) continue;
    const tier = getLegendTier(record.fameScore);
    result.combat += tier.combatBonus;
    result.daoHeart += tier.daoHeartBonus;
    result.maxQi += tier.maxQiBonus;
    if (tier.tier >= 2) result.renownedCount += 1;
    if (record.masterSeal) {
      result.masterSealedCount += 1;
      result.combat += MASTER_SEAL_COMBAT;
    }
    result.combat += chronicleCombatDelta(record);
  }
  result.combat = Math.min(PROVENANCE_COMBAT_CAP, result.combat);
  return result;
}

export function resaleMultiplierFor(provenance, grade) {
  return resaleFor(provenance, grade);
}

function resaleFor(provenance, grade) {
  let mult = 1;
  if (provenance?.masterSeal) mult += 0.2;
  if (provenance) mult += getLegendTier(provenance.fameScore).resaleBonus;
  mult += 0.12 * Math.max(0, Math.trunc(num(grade)));
  return Math.min(RESALE_MAX, Math.max(RESALE_MIN, Math.round(mult * 100) / 100));
}

/** Sale multiplier for the best unworn copy of an item (bag queue, and stowed gear memory when asked). */
export function getWeaponResaleMultiplier(state, itemId, { includeStowed = true } = {}) {
  const key = String(Number(itemId));
  let best = RESALE_MIN;
  for (const record of state.player?.gearProvenance?.bagQueue?.[key] ?? []) best = Math.max(best, resaleFor(record, record.initialGrade));
  if (includeStowed) {
    const memory = state.player?.gearMemory;
    const stack = Array.isArray(memory?.stowed?.[key]) ? memory.stowed[key] : (isObject(memory?.items?.[key]) ? [memory.items[key]] : []);
    for (const stowed of stack) if (isObject(stowed)) best = Math.max(best, resaleFor(stowed.provenance, stowed.grade));
  }
  return best;
}

function stowedCount(state, key) {
  const memory = state.player?.gearMemory;
  if (Array.isArray(memory?.stowed?.[key])) return memory.stowed[key].length;
  return isObject(memory?.items?.[key]) ? 1 : 0;
}

/**
 * Keep crafted provenance from outliving the copies in the bag. Stowed gear records occupy copies first,
 * so the queue may hold at most `remainingBagQty - stowed` entries. Drops the plainest records when `preferFresh`.
 */
export function consumeBagProvenance(state, itemId, remainingBagQty, { preferFresh = true } = {}) {
  const gp = ensureProvenanceState(state);
  const key = String(Number(itemId));
  const queue = gp.bagQueue[key];
  if (!Array.isArray(queue) || queue.length === 0) return [];
  const allowed = Math.max(0, Math.trunc(num(remainingBagQty)) - stowedCount(state, key));
  if (queue.length <= allowed) return [];
  const ordered = [...queue].sort((a, b) => (preferFresh ? num(a.fameScore) - num(b.fameScore) : num(b.fameScore) - num(a.fameScore)));
  const dropped = ordered.slice(0, queue.length - allowed);
  const droppedIds = new Set(dropped.map((r) => r.instanceId));
  const kept = queue.filter((r) => !droppedIds.has(r.instanceId));
  if (kept.length > 0) gp.bagQueue[key] = kept;
  else delete gp.bagQueue[key];
  retireProvenanceRecords(state, dropped);
  return dropped;
}

export function formatProvenanceBrief(record) {
  if (!isObject(record)) return '';
  const tier = getLegendTier(record.fameScore);
  const maker = record.masterSeal && record.masterSealLabel ? `${record.creatorName} ${record.masterSealLabel}` : record.creatorName;
  const named = record.customName ? `「${record.customName}」 · ` : '';
  return `${named}LOT ${record.lotCode} · ${maker} · ${record.qualityNameVi} · Danh vọng ${record.fameScore} · Trảm ${record.killCount} · ${tier.nameVi}`;
}

const STATUS_VI = { equipped: 'Đang mang', bag: 'Trong túi', retired: 'Đã thất lạc', wielded: 'Đang ở tay' };

export function renderWeaponLegendsSection(state) {
  const playerEntries = (Array.isArray(state?.player?.gearProvenance?.legends) ? state.player.gearProvenance.legends : []).map(entry => ({ ...entry, makerType: 'player' }));
  const npcEntries = getNpcArtifacts(state).map(projectNpcArtifact).filter(Boolean);
  const entries = [...playerEntries, ...npcEntries].sort((a, b) => num(b.fameScore) - num(a.fameScore)).map((entry, index) => ({ ...entry, rank: index + 1 }));
  const rows = entries.map((entry, index) => {
    const tier = getLegendTier(entry.fameScore);
    const title = entry.customName ? `「${entry.customName}」 ${entry.itemNameVi}` : entry.itemNameVi;
    const maker = `${entry.makerType === 'npc' ? '[NPC]' : '[Người chơi]'} ${entry.masterSeal && entry.masterSealLabel ? `${entry.creatorName} ${entry.masterSealLabel}` : entry.creatorName}`;
    const deeds = (entry.history ?? []).map((h) => h.text).join(' · ') || '—';
    return {
      cells: [title, tier.nameVi, `${entry.fameScore}`, `${entry.killCount}`, STATUS_VI[entry.status] ?? entry.status],
      commands: [],
      title,
      makerType: entry.makerType,
      rank: index + 1,
      details: [
        { label: 'Mã LOT', value: entry.lotCode },
        { label: 'Người rèn', value: maker },
        { label: 'Phẩm chế', value: entry.qualityNameVi },
        { label: 'Nơi rèn', value: entry.forgedCityName ?? 'Không rõ' },
        ...(entry.flameNameVi ? [{ label: 'Dị hỏa', value: entry.flameNameVi }] : []),
        { label: 'Danh vọng khí', value: `${entry.fameScore} (${tier.nameVi})` },
        ...(entry.status === 'wielded' ? [{ label: 'Người cầm', value: `Đang ở tay ${entry.wielderNameVi}` }] : []),
        { label: 'Chiến tích', value: `Trảm ${entry.killCount} · ${entry.battleCount} trận` },
        { label: 'Sự tích gần đây', value: deeds },
      ],
      rarityHint: tier.tier >= 3 ? 'legendary' : tier.tier >= 2 || entry.masterSeal ? 'epic' : 'rare',
      tags: ['craft'],
      isMuted: entry.status === 'retired',
    };
  });
  return {
    code: 'weapon_legends',
    titleVi: 'Thần Binh Phổ',
    heading: 'Thần Binh Phổ · Vũ Khí Lưu Danh',
    columns: ['Thần binh', 'Danh hiệu', 'Danh vọng', 'Trảm', 'Trạng thái'],
    rows,
    entries,
    isHiddenWhenEmpty: true,
    viewMode: 'DefaultTable',
  };
}

export function getPlayerForgeRank(state) {
  const section = renderWeaponLegendsSection(state);
  const index = section.entries.findIndex(entry => entry.makerType === 'player');
  return index < 0 ? null : { rank: index + 1, total: section.entries.length };
}
