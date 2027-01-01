/** What is going on in the world right now and where: feeds the "!" pointers at the edge of the map. */

export const MAX_POINTERS = 7;
export const POINTER_RADIUS = 14;
const POINTER_SPACING = 40;
const EDGE_INSET = 24;

/**
 * Events with a place on the map, most pressing first, one per place.
 * tone is a palette key: danger, gold, jade, violet.
 */
export function collectMapEvents(scene) {
  if (!scene) return [];
  const signals = scene.signals || {};
  const cityName = new Map((scene.cities || []).map((c) => [Number(c.id), c.nameVi]));
  const events = [];
  const add = (cityId, title, tone, extra = {}) => {
    if (cityId == null) return;
    events.push({ cityId: Number(cityId), title, tone, placeVi: cityName.get(Number(cityId)) || '', ...extra });
  };
  const gates = scene.gates || [];
  const addGate = (gate) => add(gate.anchorCityId, `${gate.titleVi} (Cấp ${gate.rank})`, gate.isRedGate ? 'danger' : 'violet', {
    gateId: gate.id,
    daysLeft: gate.daysRemaining,
  });
  const isUrgent = (gate) => gate.isRedGate || gate.daysRemaining <= 3;

  if (signals.calamity) add(signals.calamity.cityId, signals.calamity.titleVi, 'danger');
  for (const letter of signals.letters || []) add(letter.cityId, letter.titleVi, 'danger', { daysLeft: letter.daysRemaining });
  gates.filter(isUrgent).forEach(addGate);
  for (const e of signals.escortCityIds || []) add(e.cityId, `Hộ pháp ${e.npcNameVi}`, 'gold');
  if (signals.auction) add(signals.auction.cityId, signals.auction.titleVi, 'gold');
  if (signals.tournament) add(signals.tournament.cityId, signals.tournament.titleVi, 'jade');
  if (signals.abode?.hasLoot) add(signals.abode.cityId, `Thu hoạch ${signals.abode.nameVi}`, 'jade');
  for (const c of scene.cities || []) if (c.underSiege && c.discovered !== false) add(c.id, 'Tranh linh mạch', 'danger');
  for (const lead of signals.leads || []) add(lead.cityId, `Dấu vết: ${lead.titleVi}`, 'gold');
  for (const clue of signals.questClues || []) {
    if (!Number.isFinite(Number(clue?.cityId ?? NaN))) continue;
    add(clue.cityId, `Cổ tích (Hồi ${clue.act}/${clue.totalActs}): ${clue.label}`, 'violet');
  }
  gates.filter((g) => !isUrgent(g) && g.isRecommended).forEach(addGate);

  const seen = new Set();
  return events.filter((e) => {
    const key = e.gateId != null ? `g${e.gateId}` : `c${e.cityId}`;
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * Places one pointer per off-screen target on the line from the view center to it: as close to the edge as the
 * panels on top of the map (obstacles) and the other pointers allow.
 */
export function layoutPointers(targets, { width, height, center, obstacles = [] }) {
  const placed = [];
  const left = EDGE_INSET;
  const top = EDGE_INSET;
  const right = width - EDGE_INSET;
  const bottom = height - EDGE_INSET;
  const isBlocked = (x, y) => obstacles.some((o) => (
    x > o.left - EDGE_INSET && x < o.right + EDGE_INSET && y > o.top - EDGE_INSET && y < o.bottom + EDGE_INSET
  ));
  for (const target of targets) {
    if (placed.length >= MAX_POINTERS) break;
    const isInside = target.sx >= 0 && target.sx <= width && target.sy >= 0 && target.sy <= height;
    if (isInside && !isBlocked(target.sx, target.sy)) continue;
    const angle = Math.atan2(target.sy - center.y, target.sx - center.x);
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const reachX = ux > 0 ? (right - center.x) / ux : ux < 0 ? (left - center.x) / ux : Infinity;
    const reachY = uy > 0 ? (bottom - center.y) / uy : uy < 0 ? (top - center.y) / uy : Infinity;
    const reach = Math.min(reachX, reachY, Math.hypot(target.sx - center.x, target.sy - center.y));
    let spot = null;
    for (const shift of [0, 1, -1, 2, -2, 3, -3]) {
      for (let r = reach; r > reach * 0.3 && r > 50; r -= 8) {
        const x = clampTo(center.x + ux * r - uy * shift * POINTER_SPACING, left, right);
        const y = clampTo(center.y + uy * r + ux * shift * POINTER_SPACING, top, bottom);
        if (isBlocked(x, y)) continue;
        // Free of panels here: if another pointer holds the place, try the next one beside it.
        if (placed.every((o) => Math.hypot(o.sx - x, o.sy - y) >= POINTER_SPACING - 4)) spot = { x, y };
        break;
      }
      if (spot) break;
    }
    if (!spot) continue;
    placed.push({ sx: spot.x, sy: spot.y, angle: Math.atan2(target.sy - spot.y, target.sx - spot.x), event: target.event });
  }
  return placed;
}

function clampTo(value, low, high) {
  return Math.max(low, Math.min(high, value));
}
