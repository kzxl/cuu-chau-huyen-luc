/**
 * Binh Lịch (weapon chronicle): milestones, tally, scars, Lôi Văn, smith lineage, lives, and derived titles
 * for a provenance record. The provenance record is the weapon's soul; this module only reads and extends it.
 *
 * Record fields owned here (all optional on old saves; `ensureChronicleFields` fills them without wiping):
 * - `tally`: deed counters (`eliteKills`, `bossKills`, `tribs`, `nearDeath`, `devoured`, `repairs`, `runewords`, `realms`).
 * - `milestones`: `{ [code]: unlockDayIndex }`, bounded to `WEAPON_MILESTONES` codes.
 * - `scars`: `[{ day, cause }]`, at most `MAX_WEAPON_SCARS` (-2 combat each).
 * - `thunderScars`: count of Lôi Văn, at most `MAX_WEAPON_SCARS` (+3 combat each).
 * - `smiths`: repair/reforge lineage, at most `MAX_WEAPON_SMITHS` names (latest kept).
 * - `kiUan`: accumulated Khí Uẩn from devoured weapons.
 * - `lives`: rebirths the weapon crossed with its owner.
 * - `dormantSpirit`: snapshot of a natal spirit while unbonded, or null.
 *
 * Pure ES2022, no imports: gear-provenance and gear-memory depend on it, never the reverse.
 */

export const MAX_WEAPON_SCARS = 3;
export const MAX_WEAPON_SMITHS = 5;
export const PROVENANCE_COMBAT_CAP = 30;
export const SCAR_COMBAT_PENALTY = 2;
export const THUNDER_SCAR_COMBAT_BONUS = 3;
export const UPGRADE_LOG_CAP = 24;

export const TALLY_KEYS = Object.freeze(['eliteKills', 'bossKills', 'tribs', 'nearDeath', 'devoured', 'repairs', 'runewords', 'realms']);

const freezeAll = (entries) => Object.freeze(Object.fromEntries(entries.map((entry) => [entry.code, Object.freeze(entry)])));

/** Milestone catalog. A higher priority wins the weapon's epithet. */
export const WEAPON_MILESTONES = freezeAll([
  { code: 'first_blood', nameVi: 'Sơ Ẩm Huyết', priority: 10, descVi: 'Lần đầu uống máu kẻ địch.' },
  { code: 'hundred_battles', nameVi: 'Bách Chiến', priority: 20, descVi: 'Theo chủ trải qua trăm trận.' },
  { code: 'demon_slayer', nameVi: 'Trảm Yêu', priority: 30, descVi: 'Trảm mười cường địch.' },
  { code: 'boss_bane', nameVi: 'Diệt Vương', priority: 40, descVi: 'Hạ một bá chủ.' },
  { code: 'thunder_forged', nameVi: 'Độ Kiếp', priority: 50, descVi: 'Độ qua lôi kiếp tôi binh.' },
  { code: 'realm_witness', nameVi: 'Đồng Độ', priority: 35, descVi: 'Chứng kiến chủ nhân đột phá cảnh giới.' },
  { code: 'last_stand', nameVi: 'Hộ Chủ', priority: 45, descVi: 'Hộ chủ trong cơn thập tử nhất sinh.' },
  { code: 'devourer', nameVi: 'Thực Binh', priority: 25, descVi: 'Nuốt binh khí khác để tự dưỡng.' },
  { code: 'reforged_by', nameVi: 'Tái Tạo', priority: 15, descVi: 'Được danh tượng tu bổ, tái tạo.' },
  { code: 'crossed_life', nameVi: 'Luân Hồi', priority: 60, descVi: 'Theo chủ vượt qua luân hồi.' },
  { code: 'runeword_awakened', nameVi: 'Trận Khai', priority: 22, descVi: 'Khai mở trận văn trên thân binh.' },
]);

export const WEAPON_MILESTONE_CODES = Object.freeze(Object.keys(WEAPON_MILESTONES));

/** Grade prefix by artifact grade (0 Phàm → 5 Tiên). */
export const GRADE_PREFIXES = Object.freeze(['', 'Linh', 'Huyền', 'Địa', 'Thiên', 'Tiên']);

const HUNDRED_BATTLES = 100;
const DEMON_SLAYER_ELITES = 10;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const count = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : 0);
const clampScars = (value) => Math.min(MAX_WEAPON_SCARS, count(value));

function cleanScar(scar) {
  if (!isObject(scar)) return null;
  return { day: count(scar.day), cause: String(scar.cause || 'tribulation') };
}

const cleanName = (value) => String(value ?? '').trim();

/** Normalized copy of the chronicle fields; never mutates the record. */
function readChronicle(record) {
  const source = isObject(record) ? record : {};
  const tally = {};
  for (const key of TALLY_KEYS) tally[key] = count(source.tally?.[key]);
  const milestones = {};
  if (isObject(source.milestones)) {
    for (const code of WEAPON_MILESTONE_CODES) if (source.milestones[code] != null) milestones[code] = count(source.milestones[code]);
  }
  const scars = (Array.isArray(source.scars) ? source.scars : []).map(cleanScar).filter(Boolean).slice(0, MAX_WEAPON_SCARS);
  const smiths = (Array.isArray(source.smiths) ? source.smiths : []).map(cleanName).filter(Boolean).slice(-MAX_WEAPON_SMITHS);
  return {
    tally,
    milestones,
    scars,
    thunderScars: clampScars(source.thunderScars),
    smiths,
    kiUan: count(source.kiUan),
    lives: count(source.lives),
    dormantSpirit: isObject(source.dormantSpirit) ? { ...source.dormantSpirit } : null,
  };
}

/** Fill missing chronicle fields in place. Existing values are kept (only sanitized and bounded). */
export function ensureChronicleFields(record) {
  if (!isObject(record)) return record;
  if (!Array.isArray(record.upgradeLog)) record.upgradeLog = [];
  const clean = readChronicle(record);
  if (!isObject(record.tally)) record.tally = {};
  for (const key of TALLY_KEYS) record.tally[key] = clean.tally[key];
  if (!isObject(record.milestones)) record.milestones = {};
  for (const code of Object.keys(record.milestones)) if (!(code in clean.milestones)) delete record.milestones[code];
  for (const [code, day] of Object.entries(clean.milestones)) record.milestones[code] = day;
  record.scars = clean.scars;
  record.thunderScars = clean.thunderScars;
  record.smiths = clean.smiths;
  record.kiUan = clean.kiUan;
  record.lives = clean.lives;
  if (!isObject(record.dormantSpirit)) record.dormantSpirit = null;
  return record;
}

/** Append a dedicated upgrade-history entry; oldest entries are discarded beyond the cap. */
export function pushUpgradeLog(record, { day = 0, kind = 'upgrade', text = '' } = {}) {
  if (!isObject(record)) return null;
  const cleanText = String(text || '').trim();
  if (!cleanText) return null;
  ensureChronicleFields(record);
  const entry = { day: Math.trunc(Number(day) || 0), kind: String(kind || 'upgrade'), text: cleanText };
  record.upgradeLog.push(entry);
  if (record.upgradeLog.length > UPGRADE_LOG_CAP) record.upgradeLog.splice(0, record.upgradeLog.length - UPGRADE_LOG_CAP);
  return entry;
}

const MILESTONE_CHECKS = {
  first_blood: (r) => count(r.killCount) >= 1,
  hundred_battles: (r) => count(r.battleCount) >= HUNDRED_BATTLES,
  demon_slayer: (r) => r.tally.eliteKills >= DEMON_SLAYER_ELITES,
  boss_bane: (r) => r.tally.bossKills >= 1,
  thunder_forged: (r) => r.tally.tribs >= 1 || r.thunderScars > 0,
  realm_witness: (r) => r.tally.realms >= 1,
  last_stand: (r) => r.tally.nearDeath >= 1,
  devourer: (r) => r.tally.devoured >= 1,
  reforged_by: (r) => r.tally.repairs >= 1,
  crossed_life: (r) => r.lives >= 1,
  runeword_awakened: (r) => r.tally.runewords >= 1,
};

/**
 * Unlock every milestone the record now meets. An existing unlock day is never overwritten.
 * Returns the newly unlocked `{ code, nameVi }` in catalog order.
 */
export function evaluateMilestones(record, dayIndex = 0) {
  if (!isObject(record)) return [];
  ensureChronicleFields(record);
  const day = count(dayIndex);
  const unlocked = [];
  for (const code of WEAPON_MILESTONE_CODES) {
    if (record.milestones[code] != null) continue;
    if (!MILESTONE_CHECKS[code](record)) continue;
    record.milestones[code] = day;
    unlocked.push({ code, nameVi: WEAPON_MILESTONES[code].nameVi });
  }
  return unlocked;
}

/** A cracked tribulation leaves a scar. Returns false when the record already carries the maximum. */
export function addWeaponScar(record, { day = 0, cause = 'tribulation' } = {}) {
  if (!isObject(record)) return false;
  ensureChronicleFields(record);
  if (record.scars.length >= MAX_WEAPON_SCARS) return false;
  record.scars.push({ day: count(day), cause: String(cause || 'tribulation') });
  return true;
}

/** Surviving the next tribulation turns every scar into Lôi Văn (bounded). Returns how many scars were converted. */
export function temperScarsToThunder(record) {
  if (!isObject(record)) return 0;
  ensureChronicleFields(record);
  const room = Math.max(0, MAX_WEAPON_SCARS - record.thunderScars);
  const converted = Math.min(room, record.scars.length);
  record.thunderScars += converted;
  if (converted > 0) record.scars.splice(0, converted);
  return converted;
}

/** Add a smith to the lineage (latest `MAX_WEAPON_SMITHS` kept). Empty names are ignored. */
export function recordWeaponSmith(record, smithName = '') {
  if (!isObject(record)) return false;
  ensureChronicleFields(record);
  const name = cleanName(smithName);
  if (!name) return false;
  record.smiths.push(name);
  if (record.smiths.length > MAX_WEAPON_SMITHS) record.smiths.splice(0, record.smiths.length - MAX_WEAPON_SMITHS);
  return true;
}

/** Mend one scar: removes the oldest scar, records the smith, and counts a repair. False when there is no scar. */
export function repairWeaponScar(record, smithName = '') {
  if (!isObject(record)) return false;
  ensureChronicleFields(record);
  if (record.scars.length === 0) return false;
  record.scars.shift();
  recordWeaponSmith(record, smithName);
  record.tally.repairs += 1;
  return true;
}

/** Highest-priority unlocked milestone, or null. */
export function topMilestone(record) {
  const { milestones } = readChronicle(record);
  let best = null;
  for (const code of Object.keys(milestones)) {
    const def = WEAPON_MILESTONES[code];
    if (!best || def.priority > best.priority) best = def;
  }
  return best;
}

export function gradePrefix(grade = 0) {
  return GRADE_PREFIXES[Math.min(GRADE_PREFIXES.length - 1, count(grade))];
}

const joinWords = (...parts) => parts.filter(Boolean).join(' ');

/** Epithet of the highest-priority milestone plus the grade prefix, e.g. `Độ Kiếp Huyền`. Empty for a plain weapon. */
export function deriveWeaponTitle(record, grade = 0) {
  return joinWords(topMilestone(record)?.nameVi ?? '', gradePrefix(grade));
}

function baseNameOf(record, baseName) {
  const explicit = cleanName(baseName);
  if (explicit) return explicit;
  const stored = cleanName(record?.itemNameVi ?? record?.baseNameVi);
  if (stored) return stored;
  return record?.itemId != null ? `Vật phẩm #${record.itemId}` : 'Vô Danh Binh';
}

/**
 * `[epithet] [gradePrefix] [baseName]`; an inscribed `customName` replaces the base name as `「customName」`.
 * `baseName` is optional: callers that know the item name pass it, else the record's `itemNameVi` is used.
 */
export function displayName(record, grade = 0, baseName = null) {
  const custom = cleanName(record?.customName);
  return joinWords(deriveWeaponTitle(record, grade), custom ? `「${custom}」` : baseNameOf(record, baseName));
}

/** Combat change from scars (-2 each) and Lôi Văn (+3 each). */
export function chronicleCombatDelta(record) {
  const { scars, thunderScars } = readChronicle(record);
  return thunderScars * THUNDER_SCAR_COMBAT_BONUS - scars.length * SCAR_COMBAT_PENALTY;
}

/** Compact UI DTO. Never mutates the record. */
export function buildChronicleView(record, grade = 0, baseName = null) {
  const c = readChronicle(record);
  const milestones = Object.entries(c.milestones)
    .map(([code, day]) => ({ code, nameVi: WEAPON_MILESTONES[code].nameVi, priority: WEAPON_MILESTONES[code].priority, day }))
    .sort((a, b) => a.day - b.day || b.priority - a.priority);
  return {
    titleVi: deriveWeaponTitle(record, grade),
    displayNameVi: displayName(record, grade, baseName),
    milestones,
    tally: c.tally,
    scars: c.scars,
    thunderScars: c.thunderScars,
    smiths: c.smiths,
    kiUan: c.kiUan,
    lives: c.lives,
    // Oldest to newest, matching the chronological history convention.
    upgradeLog: (Array.isArray(record?.upgradeLog) ? record.upgradeLog : []).map((entry) => ({ day: entry.day, kind: entry.kind, text: entry.text })),
  };
}
