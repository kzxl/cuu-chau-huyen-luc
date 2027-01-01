/** Split from npc-interactions.js — shared. */
import { createRng } from '../../core/rng.js';
import { formatDateShort } from '../../core/clock.js';
import { SimError, ensureGuildAndFavorState, ensureWorldSimState } from '../../core/state.js';
import { findCity } from '../../core/world-data.js';
import { clampFinite as clamp } from '../../core/state-utils.js';
import { findHero, getNpcRelations } from '../character-data.js';
import { adjustNpcGrudge, ensureNpcStates, getNpcDynamicState } from '../world-sim.js';

export const MAX_PROPOSALS = 4;

const MAX_WORLD_FEED = 24;

const MAX_MEMORIES = 5;

const WARD_TALISMAN_ID = 28;

export const STALL_STOCK_BY_PATH = {
  alchemy: [25, 11],
  forging: [16, 31],
  beast: [33, 29],
  sword: [16, 34],
  formation: [28, 30],
  merchant: [12, 32],
  talisman: [17, 28],
  body: [11, 34]
};

export function int(value, fallback = 0) {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : fallback;
}

export function roll(state, min, max) {
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const val = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return val;
}

export function qtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, int(bag[itemId] ?? bag[String(itemId)], 0));
}

export function addBagItem(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + int(delta, 0);
  if (next < 0) throw new SimError('bag.insufficient', 'Hành trang không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

export function adjustAffinity(state, npcId, delta) {
  ensureGuildAndFavorState(state);
  const cur = int(state.social.affinity[npcId] ?? state.social.affinity[String(npcId)], 0);
  const next = clamp(cur + int(delta, 0), 0, 100);
  state.social.affinity[npcId] = next;
  return next;
}

export function adjustFavor(state, npcId, delta) {
  ensureGuildAndFavorState(state);
  const cur = int(state.social.favors[npcId] ?? state.social.favors[String(npcId)], 0);
  const next = clamp(cur + int(delta, 0), 0, 100);
  state.social.favors[npcId] = next;
  return next;
}

/**
 * Append a memory to an NPC. `textVi` stays the rendered fallback for old saves/callers; the optional
 * `{ code, params }` lets new callers store an i18n-ready memory alongside it.
 */
export function recordNpcMemory(state, npcId, tag, textVi, { code = null, params = null } = {}) {
  const sim = ensureWorldSimState(state);
  ensureNpcStates(sim);
  const st = sim.npcStates[npcId] ?? sim.npcStates[String(npcId)];
  if (!st) return;
  if (!Array.isArray(st.memories)) st.memories = [];
  const memory = {
    dayIndex: state.clock?.dayIndex ?? 0,
    tag: String(tag || 'event'),
    textVi: String(textVi || '').slice(0, 140)
  };
  if (code) memory.code = String(code).slice(0, 80);
  if (params && typeof params === 'object' && !Array.isArray(params)) memory.params = { ...params };
  st.memories.push(memory);
  if (st.memories.length > MAX_MEMORIES) {
    st.memories.splice(0, st.memories.length - MAX_MEMORIES);
  }
}

export function pushWorldFeed(state, { kind = 'news', cityId = 0, npcId = 0, titleVi = '', bodyVi = '', tone = 'info' } = {}) {
  const sim = ensureWorldSimState(state);
  if (!Array.isArray(sim.worldFeed)) sim.worldFeed = [];
  const id = Math.max(1, int(sim.nextFeedId, 1));
  sim.nextFeedId = id + 1;
  sim.worldFeed.push({
    id,
    dayIndex: state.clock?.dayIndex ?? 0,
    dateShort: formatDateShort(state.clock),
    kind: String(kind || 'news'),
    cityId: int(cityId, 0),
    npcId: int(npcId, 0),
    titleVi: String(titleVi || 'Tin Cửu Châu').slice(0, 80),
    bodyVi: String(bodyVi || '').slice(0, 180),
    tone: String(tone || 'info')
  });
  if (sim.worldFeed.length > MAX_WORLD_FEED) {
    sim.worldFeed.splice(0, sim.worldFeed.length - MAX_WORLD_FEED);
  }
}

export function applyNpcRipple(state, npcId, affinityDelta, reasonVi = '') {
  const hero = findHero(npcId);
  if (!hero) return { alliesAffected: [], rivalsAffected: [] };
  const cleanReason = String(reasonVi || 'hành sự nghĩa hiệp');
  recordNpcMemory(state, hero.id, affinityDelta >= 0 ? 'bond' : 'slight', cleanReason);

  const alliesAffected = [];
  const rivalsAffected = [];
  if (int(affinityDelta, 0) >= 10) {
    const rel = getNpcRelations(hero.id);
    for (const allyId of rel.allyIds) {
      const ally = findHero(allyId);
      if (!ally) continue;
      adjustAffinity(state, allyId, 5);
      recordNpcMemory(state, allyId, 'ally_ripple', `Nghe tin ngươi giúp ${hero.nameVi}: ${cleanReason}`);
      alliesAffected.push(ally.nameVi);
    }
    for (const rivalId of rel.rivalIds) {
      const rival = findHero(rivalId);
      if (!rival) continue;
      adjustNpcGrudge(state, rivalId, 5, `Thân cận đối thủ ${hero.nameVi}`);
      recordNpcMemory(state, rivalId, 'rival_ripple', `Để mắt vì ngươi giao hảo ${hero.nameVi}.`);
      rivalsAffected.push(rival.nameVi);
    }
    if (alliesAffected.length > 0 || rivalsAffected.length > 0) {
      pushWorldFeed(state, {
        kind: 'ripple',
        cityId: state.player?.currentCityId ?? hero.cityId,
        npcId: hero.id,
        titleVi: `Dư chấn nhân mạch quanh ${hero.nameVi}`,
        bodyVi: `Đồng hữu (${alliesAffected.join(', ') || 'không'}) nảy thiện cảm; đối thủ (${rivalsAffected.join(', ') || 'không'}) bắt đầu dè chừng.`,
        tone: 'info'
      });
    }
  }
  return { alliesAffected, rivalsAffected };
}

export function npcCityOf(sim, npc) {
  const stored = int(sim.npcLocations?.[npc.id], 0);
  if (stored > 0 && findCity(stored)) return stored;
  return npc.cityId || 1;
}

function bookValue(book, npcId) {
  if (!book || typeof book !== 'object') return 0;
  return int(book[npcId] ?? book[String(npcId)], 0);
}

function npcIsFamiliar(state, npcId) {
  const id = int(npcId, 0);
  if (id <= 0) return false;
  if (bookValue(state.social?.affinity, id) > 0 || bookValue(state.social?.favors, id) > 0) return true;
  if ((state.social?.retainers || []).some((r) => int(r?.npcId, 0) === id)) return true;
  const sim = state.worldSim;
  if (int(sim?.lineage?.spouseNpcId, 0) === id) return true;
  const dyn = getNpcDynamicState(state, id);
  return Boolean(dyn?.isNemesis);
}

/** A letter or request may come from someone already known, or from someone standing in the player's city. */
export function npcMayReachPlayer(state, npcId) {
  const npc = findHero(int(npcId, 0));
  if (!npc) return false;
  if (npcIsFamiliar(state, npc.id)) return true;
  const sim = ensureWorldSimState(state);
  return npcCityOf(sim, npc) === int(state.player?.currentCityId, 1);
}

/** Drop outreach that a stranger in another city should never have sent, including leftovers from older saves. */
export function reconcileNpcOutreach(state) {
  const sim = ensureWorldSimState(state);
  if (!Array.isArray(sim.npcProposals)) sim.npcProposals = [];
  if (!Array.isArray(sim.letters)) sim.letters = [];
  sim.npcProposals = sim.npcProposals.filter((p) => npcMayReachPlayer(state, p?.npcId));
  sim.letters = sim.letters.filter((letter) => !letter?.senderNpcId || npcMayReachPlayer(state, letter.senderNpcId));
  return sim;
}
