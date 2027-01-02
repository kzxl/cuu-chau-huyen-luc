/** Dynamic NPC cultivation states, grudges, roaming heroes, and breakthrough aid. */
import { CITIES, FACTIONS, ROUTES, citiesNear, findCity, findFaction, realmsNear } from '../../core/world-data.js';
import { createRng } from '../../core/rng.js';
import { formatDateShort } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError, ensureGuildAndFavorState, ensureWorldSimState } from '../../core/state.js';
import { DAO_PATHS, HERO_NPCS, SUB_STAGE_NAMES, findHero } from '../character-data.js';
import { awardGuildXp } from '../guilds.js';
import { scaleFatigueGain } from '../constitutions.js';
import { propagateGrudgeRipple } from '../social-dynamics.js';
import { enrichRumorIntel, previewVerifyIntel, verifyIntelRumor } from '../black-market-intel.js';
import { biomeOfCity, buildWildPack } from '../bestiary-data.js';
import { findItem } from '../economy-data.js';
import { spawnCraftRequest } from '../craft-renown.js';
import { recordNpcWieldedDeed } from '../gear-provenance.js';
import { DAYS_PER_YEAR, REALM_EXP_PER_YEAR } from '../../core/time-balance.js';
import { assertCanActAtCity, npcCityIdOf } from '../../core/presence-guards.js';
import { reconcileWorldPopulation } from './npc-population.js';
import { rollNpcArcAction, toHeroActor } from './npc-arcs.js';
import { DEED_LOG_COOLDOWN_DAYS, fnv1a, lastLifeEventDay, recordNpcLifeEvent } from '../companion/life-log.js';
import {
  applySupportSkillEffect,
  buildCombatClash,
  computeElementalMatchup,
  computeElementalThresholdCut,
  computeTacticalThresholdCut,
  recordSkillUse,
  selectCombatSkill,
} from '../combat-skills.js';

import {
  LETTER_GIFT_MAX,
  LETTER_GIFT_MIN,
  MAX_ROAMING_HEROES,
  MAX_LETTERS,
  allocId,
  cityName,
  clampInt,
  currentDay,
  dateShort,
  ensureCollections,
  int,
  isCityId,
  neighborIds,
  ownerId,
  playerCityId,
  pushChronicle,
  recordKarmaAction,
  setMarketShock,
  statsOf,
} from './shared.js';

export function affinityOf(state, npcId) {
  const book = state.social?.affinity;
  if (!book || typeof book !== 'object') return 0;
  return int(book[npcId] ?? book[String(npcId)], 0);
}

/** True when a static hero has passed of old age (sparse `npcStates[id].alive === false`). */
export function isHeroDead(world, heroId) {
  return world?.npcStates?.[heroId]?.alive === false || world?.npcStates?.[String(heroId)]?.alive === false;
}

function clearSeekCraftGoal(st) {
  delete st.goal;
  delete st.goalTargetId;
  delete st.craftDiscipline;
}

export function roamHeroes(state, world, rng, dayIndex) {
  for (const npc of HERO_NPCS) {
    if (isHeroDead(world, npc.id)) continue;
    if (world.npcStates?.[npc.id]?.goal === 'seek_craft') continue;
    const home = isCityId(npc.cityId) ? npc.cityId : 1;
    const current = isCityId(world.npcLocations[npc.id]) ? int(world.npcLocations[npc.id], home) : home;
    const neighbors = neighborIds(current);
    const npcRealm = int(world.npcStates?.[npc.id]?.realmTier, 1);
    if (npcRealm >= 2 && rng.next() < 0.2 && CITIES.length > 60) {
      // Higher-realm heroes occasionally cross overseas to the 10 outer continents (cities 61..164).
      const outer = CITIES.filter((c) => c.id >= 61);
      if (outer.length) {
        const dest = outer[(npc.id + dayIndex + rng.nextInt(0, outer.length - 1)) % outer.length];
        world.npcLocations[npc.id] = dest.id;
      }
    } else if (neighbors.length && rng.next() < 0.42) {
      const next = neighbors[(npc.id + dayIndex + rng.nextInt(0, neighbors.length - 1)) % neighbors.length];
      world.npcLocations[npc.id] = next === current ? neighbors[0] : next;
    } else {
      world.npcLocations[npc.id] = current;
    }
    if (affinityOf(state, npc.id) < 35) continue;
    if (world.letters.length >= MAX_LETTERS) continue;
    if ((dayIndex + npc.id * 3) % 18 !== 0) continue;
    const recent = world.letters.some((letter) => int(letter.senderNpcId, 0) === npc.id && dayIndex - int(letter.dayIndex, 0) < 18);
    if (recent) continue;
    const stay = int(world.npcLocations[npc.id], home);
    const giftCash = rng.nextInt(LETTER_GIFT_MIN, LETTER_GIFT_MAX);
    const used = new Set(world.letters.map((letter) => int(letter.id, 0)));
    world.letters.push({
      id: allocId(world, 'nextLetterId', used),
      dayIndex,
      senderNpcId: npc.id,
      senderNameVi: npc.nameVi,
      subjectVi: `Thư từ ${cityName(stay)}`,
      bodyVi: `${npc.nameVi} viết giữa khói loạn: giao tình đã đủ dày nên ta gửi ${giftCash} linh thạch làm lộ phí. Giữ lòng sáng, đừng để sát khí nuốt mất thương căn.`,
      giftCash,
      claimed: false,
      read: false
    });
  }
  if (world.letters.length > MAX_LETTERS) world.letters.splice(0, world.letters.length - MAX_LETTERS);
}


export const NPC_REALM_NAMES = ['Phàm Nhân', 'Luyện Khí', 'Trúc Cơ', 'Kim Đan', 'Nguyên Anh', 'Hóa Thần'];
export const GOAL_LABELS = {
  cultivate: 'Đang bế quan tu luyện',
  gather: 'Đang tìm linh dược/khoáng',
  trade: 'Đang đi buôn bán',
  hunt: 'Đang lịch luyện trừ yêu',
  breakthrough_prep: 'Sắp độ kiếp (mời hộ pháp)',
  war: 'Đang lên đường trợ trận',
  auction: 'Đang dự Đấu Giá Hội',
  forge_retreat: 'Đang bế quan rèn khí',
  alchemy_retreat: 'Đang bế quan luyện đan',
  passed: 'Đã tọa hóa'
};
export const PATH_GUILD_MAP = {
  alchemy: 'alchemist_guild',
  forging: 'forger_guild',
  talisman: 'forger_guild',
  beast: 'gatherer_guild',
  formation: 'formation_guild',
  merchant: 'formation_guild',
  sword: 'forger_guild',
  body: 'forger_guild'
};

export function parseNpcRealmTier(realmNameVi) {
  const txt = String(realmNameVi || '');
  if (txt.includes('Hóa Thần')) return 5;
  if (txt.includes('Nguyên Anh')) return 4;
  if (txt.includes('Kim Đan')) return 3;
  if (txt.includes('Trúc Cơ')) return 2;
  if (txt.includes('Luyện Khí')) return 1;
  return 1;
}

export function inferNpcDaoPath(npc) {
  const s = npc.stats || {};
  if ((s.int ?? 0) >= 92) return 'formation';
  if ((s.war ?? 0) >= 92) return 'sword';
  if ((s.com ?? 0) >= 88) return 'merchant';
  if ((s.pol ?? 0) >= 85) return 'alchemy';
  if ((s.ldr ?? 0) >= 88) return 'body';
  return DAO_PATHS[npc.id % DAO_PATHS.length].code;
}

export function ensureNpcStates(world) {
  if (!world.npcStates || typeof world.npcStates !== 'object') world.npcStates = {};
  if (!Array.isArray(world.nemesisIds)) world.nemesisIds = [];
  for (const npc of HERO_NPCS) {
    let st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
    const needsInit = !st || typeof st !== 'object';
    if (needsInit || st.realmTier == null) {
      const realmTier = parseNpcRealmTier(npc.realmNameVi);
      const daoPath = inferNpcDaoPath(npc);
      const defaults = {
        realmTier,
        subStage: npc.id % 3,
        exp: (npc.id * 17) % 60,
        daoPath,
        guildCode: PATH_GUILD_MAP[daoPath] || 'forger_guild',
        guildRank: Math.min(5, Math.max(1, realmTier)),
        goal: 'cultivate',
        goalTargetId: npc.cityId || 1,
        grudge: 0,
        powerBonus: 0,
        escortExpiresDay: 0,
        memories: []
      };
      if (needsInit) {
        st = defaults;
        world.npcStates[npc.id] = st;
      } else {
        // A stub created early (e.g. by the life log) keeps its fields and gains the cultivation defaults.
        for (const [k, v] of Object.entries(defaults)) if (st[k] === undefined) st[k] = v;
      }
    }
    if (!Array.isArray(st.memories)) st.memories = [];
  }
  world.nemesisIds = HERO_NPCS
    .filter((npc) => !isHeroDead(world, npc.id) && int((world.npcStates[npc.id] ?? world.npcStates[String(npc.id)])?.grudge, 0) >= 50)
    .map((npc) => npc.id);
  return world.npcStates;
}

export function getNpcDynamicState(state, npcId) {
  const world = ensureCollections(state);
  ensureNpcStates(world);
  const npc = findHero(npcId);
  if (!npc) return null;
  const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
  const dayNow = currentDay(state);
  const locId = isCityId(world.npcLocations?.[npc.id]) ? int(world.npcLocations[npc.id], npc.cityId) : (npc.cityId || 1);
  const subName = SUB_STAGE_NAMES[Math.max(0, Math.min(3, st.subStage || 0))] ?? 'Sơ Kỳ';
  const baseRealm = NPC_REALM_NAMES[Math.max(0, Math.min(5, st.realmTier || 1))] ?? 'Luyện Khí';
  const grudge = clampInt(st.grudge, 0, 100);
  return {
    npcId: npc.id,
    realmTier: clampInt(st.realmTier, 0, 5),
    subStage: clampInt(st.subStage, 0, 3),
    realmNameVi: `${baseRealm} · ${subName}`,
    exp: int(st.exp, 0),
    expCarry: Number(st.expCarry) || 0,
    daoPath: st.daoPath,
    guildCode: st.guildCode,
    guildRank: clampInt(st.guildRank, 1, 6),
    goal: st.goal || 'cultivate',
    goalLabelVi: GOAL_LABELS[st.goal] || 'Tự do du hành',
    goalTargetId: isCityId(st.goalTargetId) ? st.goalTargetId : locId,
    grudge,
    isNemesis: grudge >= 50,
    powerBonus: int(st.powerBonus, 0),
    escortPending: int(st.escortExpiresDay, 0) >= dayNow,
    escortExpiresDay: int(st.escortExpiresDay, 0),
    locationCityId: locId,
    memories: Array.isArray(st.memories) ? st.memories.slice(-5) : [],
    lifeLog: Array.isArray(st.lifeLog) ? st.lifeLog.map((e) => ({ ...e, params: { ...(e?.params || {}) } })) : [],
    alive: st.alive !== false,
    ...(st.alive === false ? { deathYear: st.deathYear, deathCause: st.deathCause } : {})
  };
}

/** Log a war/hunt deed at most once per DEED_LOG_COOLDOWN_DAYS so the life log is not flooded. */
function logNpcDeed(state, npc, st, goal, cityId, dayIndex) {
  if (dayIndex - lastLifeEventDay(st, 'deed') < DEED_LOG_COOLDOWN_DAYS) return;
  recordNpcLifeEvent(state, npc.id, { dayIndex, code: `npc.life.deed.${goal}`, params: {}, cityId, tag: 'deed' });
}

/** Records an NPC-wielded legend deed and logs a `weapon_legend` milestone when the weapon ranks up. */
function recordWieldedDeedWithLegend(state, npc, summary, fameDelta, cityId, dayIndex) {
  const gp = state.player?.gearProvenance;
  const held = Array.isArray(gp?.npcWielded) ? gp.npcWielded.find((x) => int(x?.npcId, 0) === npc.id) : null;
  const before = held && Array.isArray(gp?.legends) ? int(gp.legends.find((x) => x.instanceId === held.instanceId)?.legendTier, 0) : null;
  const entry = recordNpcWieldedDeed(state, npc.id, { summary, fameDelta });
  if (entry && before != null && int(entry.legendTier, 0) > before) {
    recordNpcLifeEvent(state, npc.id, {
      dayIndex,
      code: 'npc.life.weapon_legend',
      params: { weapon: entry.customName || entry.itemNameVi || '' },
      cityId,
      tag: 'weapon_legend',
    });
  }
  return entry;
}

export function adjustNpcGrudge(state, npcId, delta, reasonVi = '', { ripple = true } = {}) {
  const world = ensureCollections(state);
  ensureNpcStates(world);
  const npc = findHero(npcId);
  if (!npc) return 0;
  const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
  const before = int(st.grudge, 0);
  const after = clampInt(before + int(delta, 0), 0, 100);
  st.grudge = after;
  world.nemesisIds = HERO_NPCS
    .filter((h) => !isHeroDead(world, h.id) && int((world.npcStates[h.id] ?? world.npcStates[String(h.id)])?.grudge, 0) >= 50)
    .map((h) => h.id);
  if (before < 50 && after >= 50) {
    pushChronicle(state, {
      dayIndex: currentDay(state),
      dateShort: dateShort(currentDay(state)),
      title: `Kết Tử Địch: ${npc.nameVi}`,
      narrative: `${npc.nameVi} ghi hận sâu nặng (${after}/100)${reasonVi ? `: ${reasonVi}` : ''}. Đề phòng bị phục kích trên linh lộ!`,
      cityId: int(world.npcLocations?.[npc.id], npc.cityId || 1),
      nameVi: cityName(int(world.npcLocations?.[npc.id], npc.cityId || 1))
    });
  }
  if (ripple && int(delta, 0) > 0 && (after >= 50 || int(delta, 0) >= 25)) {
    propagateGrudgeRipple(state, npc.id, int(delta, 0), reasonVi, {
      afterGrudge: after,
      adjustGrudgeFn: (s, allyId, d, r) => adjustNpcGrudge(s, allyId, d, r, { ripple: false }),
      recordMemoryFn: (s, allyId, tag, text) => {
        const allySt = world.npcStates[allyId] ?? world.npcStates[String(allyId)];
        if (!allySt) return;
        if (!Array.isArray(allySt.memories)) allySt.memories = [];
        allySt.memories.push({ dayIndex: currentDay(s), tag, textVi: String(text || '').slice(0, 140) });
        if (allySt.memories.length > 5) allySt.memories.splice(0, allySt.memories.length - 5);
      },
      pushFeedFn: (s, entry) => {
        if (!Array.isArray(world.worldFeed)) world.worldFeed = [];
        const fid = Math.max(1, int(world.nextFeedId, 1));
        world.nextFeedId = fid + 1;
        world.worldFeed.push({ id: fid, dayIndex: currentDay(s), dateShort: dateShort(currentDay(s)), ...entry });
        if (world.worldFeed.length > 24) world.worldFeed.splice(0, world.worldFeed.length - 24);
      }
    });
  }
  return after;
}

export function stepTowardCity(fromId, targetId) {
  if (!isCityId(fromId) || !isCityId(targetId) || fromId === targetId) return fromId;
  const neighbors = neighborIds(fromId);
  if (!neighbors.length) return fromId;
  if (neighbors.includes(targetId)) return targetId;
  const target = findCity(targetId);
  if (!target) return fromId;
  let best = neighbors[0];
  let bestDist = Infinity;
  for (const nId of neighbors) {
    const nCity = findCity(nId);
    if (!nCity) continue;
    const dist = Math.hypot(nCity.x - target.x, nCity.y - target.y);
    if (dist < bestDist) { bestDist = dist; best = nId; }
  }
  return best;
}

export { reconcileWorldPopulation };

export function simulateNpcs(state, world, rng, dayIndex) {
  ensureNpcStates(world);
  // Dynamic population: once per 360-day year, isolated RNG (never touches `rng`).
  if (world.lastPopulationYear !== Math.floor(Math.max(0, int(dayIndex, 0)) / DAYS_PER_YEAR)) {
    reconcileWorldPopulation(state, dayIndex);
  }
  const favorBook = state.social?.favors || {};
  for (const npc of HERO_NPCS) {
    const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
    const dead = isHeroDead(world, npc.id);
    // Dead heroes (old age or explicit `dead`) drop any stale craft pilgrimage.
    if ((dead || st?.dead === true) && st?.goal === 'seek_craft') clearSeekCraftGoal(st);
    if (dead || !st) continue;
    const home = isCityId(npc.cityId) ? npc.cityId : 1;
    const roamable = citiesNear(home);
    const current = isCityId(world.npcLocations[npc.id]) ? int(world.npcLocations[npc.id], home) : home;
    // Dao wounds heal one year per 360-day year boundary (sparse key deleted once healed).
    if (st && st.daoWoundYears !== undefined && dayIndex % DAYS_PER_YEAR === 0) {
      const left = int(st.daoWoundYears, 0) - 1;
      if (left <= 0) delete st.daoWoundYears;
      else st.daoWoundYears = left;
    }
    if (st.goal === 'seek_craft') {
      const target = int(st.goalTargetId, 0);
      if (!isCityId(target)) {
        // Missing/invalid destination: abandon the pilgrimage and fall through to normal goal logic.
        clearSeekCraftGoal(st);
        st.goal = 'cultivate';
      } else {
        if (current !== target) world.npcLocations[npc.id] = stepTowardCity(current, target);
        else {
          // Discipline-agnostic (forging, alchemy, talisman, cooking, appraisal); spawnCraftRequest
          // validates the key and no-ops on unknown ones. Legacy saves without a key default to forging.
          spawnCraftRequest(state, npc.id, st.craftDiscipline || 'forging');
          clearSeekCraftGoal(st);
          st.goal = 'cultivate';
          st.goalTargetId = home;
        }
        continue;
      }
    }
    if ((dayIndex + npc.id) % 5 !== 0) continue;

    // 1. Goal deduction based on world events & Dao path
    let arcRetreat = null;
    const factionWar = world.wars.find((w) => int(w.attackerId, 0) === npc.factionId || int(w.defenderId, 0) === npc.factionId);
    if (world.auction?.active && ['merchant', 'alchemy', 'forging', 'sword'].includes(st.daoPath) && rng.next() < 0.45) {
      st.goal = 'auction';
      st.goalTargetId = world.auction.cityId;
    } else if (factionWar) {
      st.goal = 'war';
      st.goalTargetId = factionWar.targetCityId;
    } else if (st.exp >= 90 && st.realmTier < 5) {
      st.goal = 'breakthrough_prep';
      st.goalTargetId = current;
    } else if ((arcRetreat = rollArcRetreat(state, npc, dayIndex))) {
      // Archetype-driven craft retreat (isolated RNG, so the shared world `rng` stream is unchanged).
      st.goal = arcRetreat;
      st.goalTargetId = home;
    } else if (st.daoPath === 'alchemy' || st.daoPath === 'beast') {
      st.goal = 'gather';
      st.goalTargetId = roamable[(npc.id * 7 + Math.floor(dayIndex / 15)) % roamable.length].id;
    } else if (st.daoPath === 'merchant') {
      st.goal = 'trade';
      st.goalTargetId = roamable[(npc.id * 11 + Math.floor(dayIndex / 10)) % roamable.length].id;
    } else if (st.daoPath === 'sword' || st.daoPath === 'body') {
      st.goal = 'hunt';
      st.goalTargetId = roamable[(npc.id * 5 + Math.floor(dayIndex / 12)) % roamable.length].id;
    } else {
      st.goal = 'cultivate';
      st.goalTargetId = home;
    }

    // 2. Steer movement toward goal target
    if (st.goalTargetId && st.goalTargetId !== current) {
      world.npcLocations[npc.id] = stepTowardCity(current, st.goalTargetId);
    }

    // 3. Autonomous cultivation & breakthrough progression
    const tier = Math.min(4, Math.max(0, int(st.realmTier, 1)));
    const pathScale = st.daoPath === 'sword' || st.daoPath === 'body' ? 1.12 : st.daoPath === 'formation' ? 1.08 : 1;
    const woundScale = int(st.daoWoundYears, 0) > 0 ? 0.5 : 1;
    st.expCarry = Math.max(0, Number(st.expCarry) || 0) + (REALM_EXP_PER_YEAR[tier] / 72) * 1.4 * pathScale * woundScale * (0.7 + rng.next() * 0.8);
    const expGain = Math.floor(st.expCarry);
    st.expCarry -= expGain;
    st.exp = int(st.exp, 0) + expGain;
    rollNpcOpportunity(state, world, npc, st, current, dayIndex, rng);
    st.powerBonus = clampInt(int(st.powerBonus, 0) + (st.goal === 'hunt' ? 1 : 0), 0, 120);
    if (st.goal === 'hunt' || st.goal === 'war') {
      const deedCity = int(world.npcLocations[npc.id], current);
      recordWieldedDeedWithLegend(state, npc, `${npc.nameVi} lập chiến công`, 3, deedCity, dayIndex);
      logNpcDeed(state, npc, st, st.goal, deedCity, dayIndex);
    }
    if (st.exp >= 100) {
      st.exp -= 100;
      st.subStage = int(st.subStage, 0) + 1;
      if (st.subStage > 3) {
        if (st.realmTier < 5) {
          const aff = affinityOf(state, npc.id);
          const favor = int(favorBook[npc.id] ?? favorBook[String(npc.id)], 0);
          if ((aff >= 15 || favor >= 10) && int(st.escortExpiresDay, 0) < dayIndex && world.letters.length < MAX_LETTERS) {
            st.goal = 'breakthrough_prep';
            st.subStage = 3;
            st.exp = 95;
            st.escortExpiresDay = dayIndex + 12;
            const used = new Set(world.letters.map((l) => int(l.id, 0)));
            const stay = int(world.npcLocations[npc.id], home);
            const nextName = NPC_REALM_NAMES[Math.min(5, st.realmTier + 1)];
            world.letters.push({
              id: allocId(world, 'nextLetterId', used),
              dayIndex,
              senderNpcId: npc.id,
              senderNameVi: npc.nameVi,
              kind: 'escort_request',
              cityId: stay,
              subjectVi: `Mời hộ pháp độ kiếp ${nextName}`,
              bodyVi: `${npc.nameVi} chuẩn bị độ kiếp ${nextName} tại ${cityName(stay)}. Kính mời đạo hữu hộ pháp trong 12 ngày để kết +35 Ân Tình!`,
              giftCash: 0,
              claimed: true,
              read: false
            });
          } else if (rng.next() < 0.55) {
            st.realmTier = Math.min(5, st.realmTier + 1);
            st.subStage = 0;
            st.powerBonus = clampInt(int(st.powerBonus, 0) + 12, 0, 120);
            if (st.guildRank < 6 && st.realmTier >= st.guildRank) st.guildRank += 1;
            const stay = int(world.npcLocations[npc.id], home);
            recordNpcLifeEvent(state, npc.id, {
              dayIndex,
              code: 'npc.life.breakthrough',
              params: { realm: NPC_REALM_NAMES[st.realmTier] },
              cityId: stay,
              tag: 'breakthrough',
            });
            pushChronicle(state, {
              dayIndex,
              dateShort: dateShort(dayIndex),
              title: `${npc.nameVi} độ kiếp thành công`,
              narrative: `${npc.nameVi} tự lực phá cảnh lên ${NPC_REALM_NAMES[st.realmTier]} tại ${cityName(stay)}.`,
              cityId: stay,
              nameVi: cityName(stay)
            });
            if (!Array.isArray(world.worldFeed)) world.worldFeed = [];
            const fid = Math.max(1, int(world.nextFeedId, 1));
            world.nextFeedId = fid + 1;
            world.worldFeed.push({
              id: fid,
              dayIndex,
              dateShort: dateShort(dayIndex),
              kind: 'breakthrough',
              cityId: stay,
              npcId: npc.id,
              titleVi: `${npc.nameVi} phá cảnh`,
              bodyVi: `Đột phá lên ${NPC_REALM_NAMES[st.realmTier]} tại ${cityName(stay)}.`,
              tone: 'epic'
            });
            if (world.worldFeed.length > 24) world.worldFeed.splice(0, world.worldFeed.length - 24);
          } else {
            st.subStage = 3;
            st.exp = 40;
            if (!hasActiveDaoCompanionBond(world, npc.id)) {
              const stay = int(world.npcLocations[npc.id], home);
              if (rollHeroTribulationDeath(state, world, npc, st, stay, dayIndex)) continue;
              if (st.realmTier >= 2) {
                st.daoWoundYears = st.realmTier >= 4 ? 2 : 1;
                recordNpcLifeEvent(state, npc.id, {
                  dayIndex,
                  code: 'npc.life.dao_wound',
                  params: { realm: NPC_REALM_NAMES[Math.min(5, st.realmTier)], years: st.daoWoundYears },
                  cityId: stay,
                  tag: 'dao_wound',
                });
              }
            }
          }
        } else {
          st.subStage = 3;
          st.exp = 99;
        }
      }
    }

    // 4. Slow grudge decay below nemesis threshold
    if (dayIndex % 20 === 0 && st.grudge > 0 && st.grudge < 50) {
      st.grudge = Math.max(0, st.grudge - 1);
    }
  }
  world.nemesisIds = HERO_NPCS
    .filter((npc) => !isHeroDead(world, npc.id) && int((world.npcStates[npc.id] ?? world.npcStates[String(npc.id)])?.grudge, 0) >= 50)
    .map((npc) => npc.id);
}

/**
 * Archetype + life-stage weighted action for a hero's fallback goal. Returns `forge_retreat`
 * (forge grandmasters rolling `forge`), `alchemy_retreat` (healer-alchemists rolling `brew`),
 * or null to keep the Dao-path default. Uses an isolated RNG seeded from (npc.id, dayIndex).
 */
function rollArcRetreat(state, npc, dayIndex) {
  const daoPath = (state.worldSim?.npcStates?.[npc.id] ?? state.worldSim?.npcStates?.[String(npc.id)])?.daoPath;
  if (daoPath !== 'forging' && daoPath !== 'talisman' && daoPath !== 'alchemy') return null;
  // toHeroActor derives `arc` (deriveNpcArchetype) and `stage` (deriveLifeStage) read-only.
  const actor = toHeroActor(state, npc, dayIndex);
  if (actor.arc !== 'forge_grandmaster' && actor.arc !== 'healer_alchemist') return null;
  const action = rollNpcArcAction(actor, createRng(fnv1a(`arc:${npc.id}:${dayIndex}`)));
  if (actor.arc === 'forge_grandmaster' && action === 'forge') return 'forge_retreat';
  if (actor.arc === 'healer_alchemist' && action === 'brew') return 'alchemy_retreat';
  return null;
}

function rollNpcOpportunity(state, world, npc, st, cityId, dayIndex, rng) {
  if (rng.next() >= 0.03) return;
  const cityName = findCity(cityId)?.nameVi ?? 'địa phương';
  const choices = st.daoPath === 'alchemy' || st.daoPath === 'beast'
    ? ['spirit_herb', 'beast_encounter', 'relic_find']
    : st.daoPath === 'sword' || st.daoPath === 'body'
      ? ['beast_encounter', 'enlightenment', 'relic_find']
      : ['enlightenment', 'realm_glimpse', 'relic_find'];
  if (st.daoPath === 'forging' || st.daoPath === 'talisman') choices.push('master_ore');
  if (st.daoPath === 'alchemy') choices.push('ancient_recipe');
  const code = choices[rng.nextInt(0, choices.length - 1)];
  const memory = { dayIndex, code: `npc.mem.${code}`, params: { city: cityName }, textVi: '' };
  if (code === 'enlightenment') { st.exp += 8 + rng.nextInt(0, 8); memory.textVi = `Chợt ngộ đạo cơ bên ${cityName}.`; }
  if (code === 'relic_find' || code === 'beast_encounter') {
    st.powerBonus = clampInt(int(st.powerBonus, 0) + 2, 0, 120);
    memory.textVi = code === 'relic_find' ? `Đào được di vật nhỏ tại ${cityName}.` : `Đánh lui hung thú gần ${cityName}.`;
    recordWieldedDeedWithLegend(state, npc, `${npc.nameVi}: ${memory.textVi}`, 2, cityId, dayIndex);
  }
  if (code === 'spirit_herb') { st.lifespanBonus = Math.min(40, int(st.lifespanBonus, 0) + 2); memory.textVi = `Hái được linh dược dưỡng thọ ở ${cityName}.`; }
  if (code === 'realm_glimpse') { memory.textVi = `Cảm nhận bí cảnh lay động tại ${cityName}.`; }
  if (code === 'master_ore') { st.craftBonus = Math.min(20, (Number(st.craftBonus) || 0) + 5); memory.textVi = `Tìm được quặng tinh luyện thượng hạng ở ${cityName}.`; }
  if (code === 'ancient_recipe') { st.alchemyBonus = Math.min(20, (Number(st.alchemyBonus) || 0) + 5); memory.textVi = `Đắc được cổ đan phương thất truyền tại ${cityName}.`; }
  st.memories ??= [];
  st.memories.push(memory);
  if (st.memories.length > 5) st.memories.splice(0, st.memories.length - 5);
  recordNpcLifeEvent(state, npc.id, { dayIndex, code: `npc.life.opportunity.${code}`, params: {}, cityId, tag: 'opportunity' });
  if (state.worldSim?.lineage?.bonds?.[npc.id] || state.worldSim?.lineage?.bonds?.[String(npc.id)]) {
    if (rng.next() < 0.25) st.memories.push({ dayIndex, code: 'npc.mem.bond_warmth', params: {}, textVi: 'Nhớ đến đạo lữ, lòng thêm ấm áp.' });
    if (st.memories.length > 5) st.memories.splice(0, st.memories.length - 5);
  }
}

/** Hero tribulation mortality on an unescorted failed breakthrough, by realm tier (tiers < 3 are safe). */
const HERO_TRIBULATION_DEATH_CHANCE = Object.freeze({ 3: 0.06, 4: 0.10 });

/** True while the hero is bound to the player as an active (not yet passed) Dao Companion. */
function hasActiveDaoCompanionBond(world, heroId) {
  const bonds = world?.lineage?.bonds;
  if (!Array.isArray(bonds)) return false;
  return bonds.some((b) => int(b?.npcId, 0) === heroId && b?.passedDay == null);
}

/**
 * Rolls Thiên Kiếp mortality for an unescorted failed breakthrough at realm tier >= 3. Uses an
 * isolated RNG seeded from (npc.id, dayIndex) so the shared world `rng` stream is unchanged.
 * On death, marks the sparse npcState deceased and publishes life log, chronicle, and world feed.
 */
function rollHeroTribulationDeath(state, world, npc, st, stay, dayIndex) {
  const tier = int(st.realmTier, 1);
  const chance = HERO_TRIBULATION_DEATH_CHANCE[Math.min(4, tier)] ?? 0;
  if (tier < 3 || !(chance > 0)) return false;
  if (createRng(fnv1a(`trib:${npc.id}:${dayIndex}`)).next() >= chance) return false;
  st.alive = false;
  st.deathYear = Math.floor(dayIndex / DAYS_PER_YEAR);
  st.deathDay = dayIndex;
  st.deathCause = 'tribulation';
  st.goal = 'passed';
  if (st.daoWoundYears !== undefined) delete st.daoWoundYears;
  const realm = NPC_REALM_NAMES[Math.min(5, tier + 1)];
  recordNpcLifeEvent(state, npc.id, {
    dayIndex,
    code: 'npc.life.tribulation_death',
    params: { realm, tier },
    cityId: stay,
    tag: 'passing',
  });
  pushChronicle(state, {
    dayIndex,
    dateShort: dateShort(dayIndex),
    title: `${npc.nameVi} vẫn lạc dưới Thiên Kiếp`,
    narrative: `${npc.nameVi} độ kiếp ${realm} thất bại tại ${cityName(stay)}, thân tử đạo tiêu dưới lôi kiếp.`,
    cityId: stay,
    nameVi: cityName(stay),
  });
  if (!Array.isArray(world.worldFeed)) world.worldFeed = [];
  const fid = Math.max(1, int(world.nextFeedId, 1));
  world.nextFeedId = fid + 1;
  world.worldFeed.push({
    id: fid,
    dayIndex,
    dateShort: dateShort(dayIndex),
    kind: 'passing',
    cityId: stay,
    npcId: npc.id,
    titleVi: `${npc.nameVi} vẫn lạc`,
    bodyVi: `Độ kiếp ${realm} thất bại, vẫn lạc dưới Thiên Kiếp tại ${cityName(stay)}.`,
    tone: 'danger',
  });
  if (world.worldFeed.length > 24) world.worldFeed.splice(0, world.worldFeed.length - 24);
  return true;
}

export function helpNpcBreakthrough(state, npcIdRaw) {
  const world = ensureCollections(state);
  ensureNpcStates(world);
  ensureGuildAndFavorState(state);
  const npc = findHero(int(npcIdRaw, 0));
  if (!npc) throw new SimError('npc.not_found', 'Không tìm thấy danh sĩ này.');
  assertCanActAtCity(state, npcCityIdOf(state, npc.id, npc.cityId), npc.nameVi, 'Hộ pháp độ kiếp');
  if (isHeroDead(world, npc.id)) throw new SimError('npc.deceased', `${npc.nameVi} đã tọa hóa.`);
  const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
  const dayNow = currentDay(state);
  if (int(st.escortExpiresDay, 0) < dayNow) {
    throw new SimError('npc.no_escort_request', `${npc.nameVi} hiện không có lời mời hộ pháp độ kiếp.`);
  }
  if ((state.player?.stamina ?? 0) < 15) {
    throw new SimError('npc.stamina', 'Cần tối thiểu 15 thể lực để hộ pháp độ kiếp.');
  }
  state.player.stamina = Math.max(0, (state.player.stamina || 0) - 15);
  state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 8));
  st.realmTier = Math.min(5, int(st.realmTier, 1) + 1);
  st.subStage = 0;
  st.exp = 0;
  st.escortExpiresDay = 0;
  st.goal = 'cultivate';
  // Escorted breakthroughs are always safe and mend any lingering Dao wound.
  if (st.daoWoundYears !== undefined) delete st.daoWoundYears;
  st.powerBonus = clampInt(int(st.powerBonus, 0) + 18, 0, 120);

  state.social.favors[npc.id] = clampInt(int(state.social.favors[npc.id] ?? state.social.favors[String(npc.id)], 0) + 35, 0, 100);
  state.social.affinity[npc.id] = clampInt(int(state.social.affinity[npc.id] ?? state.social.affinity[String(npc.id)], 0), 0, 100);
  state.social.affinity[npc.id] = clampInt(state.social.affinity[npc.id] + 20, 0, 100);
  state.player.fame = clampInt(int(state.player.fame, 0) + 30, 0, 99999);
  const cityId = playerCityId(state);
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  state.bag[cityId][25] = (state.bag[cityId][25] ?? 0) + 1;

  const realmLabel = NPC_REALM_NAMES[st.realmTier];
  recordNpcLifeEvent(state, npc.id, {
    dayIndex: dayNow,
    code: 'npc.life.breakthrough_escorted',
    params: { realm: realmLabel, helper: String(state.player?.name || 'Đạo hữu') },
    cityId: int(world.npcLocations?.[npc.id], npc.cityId || 1),
    tag: 'breakthrough',
  });
  pushChronicle(state, {
    dayIndex: dayNow,
    dateShort: dateShort(dayNow),
    title: `Hộ pháp ${npc.nameVi}`,
    narrative: `Giúp ${npc.nameVi} vượt kiếp lên ${realmLabel}. Nhận +35 Ân Tình, +20 Hảo Cảm, +30 Danh Vọng & 1 Thanh Tâm Đan!`,
    cityId,
    nameVi: cityName(cityId)
  });
  return {
    message: `Hộ pháp thành công! ${npc.nameVi} đột phá lên ${realmLabel}. Nhận +35 Ân Tình, +20 Hảo Cảm, +30 Danh & 1 Thanh Tâm Đan!`,
    daysAdvanced: 1
  };
}

