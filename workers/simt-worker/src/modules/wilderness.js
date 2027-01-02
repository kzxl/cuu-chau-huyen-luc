/** Wilderness (Rừng/Núi) 3-beat expedition engine, signature wild lairs, passing/distressed NPCs, and bestiary tracker. */
import { createRng } from '../core/rng.js';
import { addDays, toDayIndex } from '../core/clock.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import {
  SimError,
  ensureCultivationState,
  ensureInteractiveState,
  ensureWorldSimState,
  syncSubStage,
} from '../core/state.js';
import { CULTIVATION_TIERS, findCity } from '../core/world-data.js';
import { bloodMetric, clampFinite as clamp, logChronicle } from '../core/state-utils.js';
import { HERO_NPCS } from './character-data.js';
import { findItem } from './economy-data.js';
import { awardGuildXp, getGuildRank } from './guilds.js';
import { bookmarkWildNode, evaluateHarvestReadiness, forceHarvestNode } from './wild-harvest-marks.js';
import { riskCompanion, sharePartyLoot } from './party.js';
import { rollRecipeScrollDrop } from './recipe-scrolls.js';
import { applyDaoCombatTechnique, computeCombatBreakdown, daoCombatTechnique, formatDaoCombatNote, scaleDaoCombatFatigue } from './character-power.js';
import { computeCombatAffixModifiers } from './crafting-affixes.js';
import { computeMonsterLootScaling, rollMonsterMods } from './monster-mods.js';
import { grantSealDrop } from './skills/support-seals.js';
import {
  ELEMENT_LABELS_VI,
  applyLoseFatigueCut,
  applySupportSkillEffect,
  buildCombatClash,
  buildEnemyDefenseProfile,
  buildFoeSight,
  buildMatchupOptions,
  buildPlayerDefenseProfile,
  computeElementalMatchup,
  computeElementalThresholdCut,
  computeTacticalThresholdCut,
  hash32,
  learnBasicSkill,
  pickGateSkillDrop,
  recordSkillUse,
  resolveCombatMitigation,
  selectCombatSkill,
  skillTargeting,
  combatBeatDelta,
  combatProgressNotes,
  tidyCombatBeats,
} from './combat-skills.js';
import { appraisalProgress } from './appraisal.js';
import { listSessionConsumables, useBagConsumable } from './economy/commands.js';
import { scaleFatigueGain } from './constitutions.js';
import { applyFightHeartDemon, formatUnlockedTitlesNote, resolveDefeatWound } from './character/combat.js';
import { computeFlameCombatBonus } from './flame-tribulation.js';
import { resolveBeastThreatCut } from './skills/combat.js';
import { awardBeastBattleXp, computeBeastTacticalSupport, recordTameableBeast } from './spirit-beasts.js';
import { computeResistanceBonuses, computeTitleBonuses, evaluateAndUnlockTitles, recordResistanceXp, recordTitleProgress } from './resistances-titles.js';
import { consumeFieldFormationForCombat } from './tactics-avatar-queue.js';
import { endingRewardVi, pushSessionBeat } from './event-beats.js';
import { recordKarmaAction } from './world-sim.js';
import { recordGearDeed } from './gear-memory.js';
import { consumeFarmJuiceForRun, getCelestialMutation, rollTargetFarmBias, computePushDeeperScaling } from './farm-systems.js';
import { applyNpcRipple, recordNpcMemory } from './npc-interactions.js';
import {
  MEATLESS_FAMILIES,
  BIOMES,
  MONSTER_FAMILIES,
  WILD_LAIRS,
  biomeOfCity,
  buildWildPack,
  findWildLair,
  wildLairWorldPosition,
  wildSiteOfCity,
} from './bestiary-data.js';
export { buildWildPack };

const MAX_DAILY_TRIPS = 4;
const MAX_VISITS = 40;
const MAX_BESTIARY_ENTRIES = 64;
const LONGEVITY_PILL_ID = 112;

function roll(state, min, max) {
  const rng = createRng((state.rngState ?? 1) >>> 0 || 1);
  const val = rng.nextInt(min, max);
  state.rngState = rng.getSeed();
  return val;
}

function qtyAt(state, cityId, itemId) {
  const bag = state.bag?.[cityId];
  if (!bag) return 0;
  return Math.max(0, Math.trunc(Number(bag[itemId] ?? bag[String(itemId)] ?? 0)));
}

function addBagItem(state, cityId, itemId, delta) {
  if (!state.bag) state.bag = {};
  if (!state.bag[cityId]) state.bag[cityId] = {};
  const next = qtyAt(state, cityId, itemId) + delta;
  if (next < 0) throw new SimError('bag.insufficient', 'Hành trang không đủ vật phẩm.');
  if (next === 0) {
    delete state.bag[cityId][itemId];
    delete state.bag[cityId][String(itemId)];
  } else {
    state.bag[cityId][itemId] = next;
  }
}

function advanceClockLocal(state, days) {
  const span = Math.max(0, Math.trunc(days));
  if (span <= 0) return;
  const next = addDays(state.clock, span);
  state.clock.year = next.year;
  state.clock.month = next.month;
  state.clock.day = next.day;
  state.clock.dayIndex = toDayIndex(next);
  state.clock.turn = (state.clock.turn || 1) + span;
}

function closestLairForCity(cityId) {
  const city = findCity(cityId);
  if (!city) return WILD_LAIRS[0];
  const sameCont = WILD_LAIRS.filter((l) => l.continent === city.continent);
  const pool = sameCont.length > 0 ? sameCont : WILD_LAIRS;
  let best = pool[0];
  let bestDist = Infinity;
  for (const l of pool) {
    const anchor = findCity(l.anchorCityId) ?? city;
    const d = Math.hypot((anchor.x ?? 0) - (city.x ?? 0), (anchor.y ?? 0) - (city.y ?? 0));
    if (d < bestDist) {
      bestDist = d;
      best = l;
    }
  }
  return best;
}

export function ensureWildState(state) {
  if (!state.wilds || typeof state.wilds !== 'object') {
    const starterLair = closestLairForCity(state.player?.currentCityId ?? 45);
    state.wilds = {
      discoveredLairIds: starterLair ? [starterLair.id] : [],
      visits: {},
      bestiary: {},
      dailyTrips: { dayIndex: state.clock?.dayIndex ?? 0, counts: {} },
    };
  }
  if (!Array.isArray(state.wilds.discoveredLairIds)) state.wilds.discoveredLairIds = [];
  if (!state.wilds.visits || typeof state.wilds.visits !== 'object') state.wilds.visits = {};
  if (!state.wilds.bestiary || typeof state.wilds.bestiary !== 'object') state.wilds.bestiary = {};
  if (!state.wilds.dailyTrips || typeof state.wilds.dailyTrips !== 'object') {
    state.wilds.dailyTrips = { dayIndex: state.clock?.dayIndex ?? 0, counts: {} };
  }
  if (!state.wilds.dailyTrips.counts || typeof state.wilds.dailyTrips.counts !== 'object') {
    state.wilds.dailyTrips.counts = {};
  }
  return state.wilds;
}

export function isWildLairDiscovered(state, lairId) {
  const wilds = ensureWildState(state);
  return wilds.discoveredLairIds.includes(Number(lairId));
}

export function discoverWildLair(state, lairId) {
  const wilds = ensureWildState(state);
  const id = Number(lairId);
  if (!Number.isInteger(id) || id <= 0) return false;
  if (wilds.discoveredLairIds.includes(id)) return false;
  wilds.discoveredLairIds.push(id);
  return true;
}

export function recordBestiaryKill(state, { code, nameVi, glyph, biome, element, isBoss = false, count = 1 } = {}) {
  const key = String(code || nameVi || '').trim();
  if (!key) return;
  const wilds = ensureWildState(state);
  const existing = wilds.bestiary[key];
  if (!existing && Object.keys(wilds.bestiary).length >= MAX_BESTIARY_ENTRIES) return;
  wilds.bestiary[key] = {
    code: key,
    nameVi: String(nameVi || existing?.nameVi || key),
    glyph: String(glyph || existing?.glyph || '妖'),
    biome: String(biome || existing?.biome || 'forest'),
    element: String(element || existing?.element || 'mộc'),
    isBoss: Boolean(isBoss || existing?.isBoss),
    kills: Math.max(0, Math.trunc(Number(existing?.kills) || 0)) + Math.max(1, Math.trunc(Number(count) || 1)),
    lastDay: state.clock?.dayIndex ?? 0,
  };
}

function bumpDailyTrip(state, key) {
  const wilds = ensureWildState(state);
  const day = state.clock?.dayIndex ?? 0;
  if (wilds.dailyTrips.dayIndex !== day) {
    wilds.dailyTrips.dayIndex = day;
    wilds.dailyTrips.counts = {};
  }
  const used = Math.max(0, Math.trunc(Number(wilds.dailyTrips.counts[key]) || 0));
  if (used >= MAX_DAILY_TRIPS) {
    throw new SimError('wild.daily_limit', `Hôm nay đã thám hiểm nơi này đủ ${MAX_DAILY_TRIPS} lượt. Hãy nghỉ hoặc chuyển sang vùng khác.`);
  }
  wilds.dailyTrips.counts[key] = used + 1;
}

function recordVisit(state, key) {
  const wilds = ensureWildState(state);
  const prev = wilds.visits[key];
  wilds.visits[key] = {
    n: Math.max(0, Math.trunc(Number(prev?.n) || 0)) + 1,
    lastDay: state.clock?.dayIndex ?? 0,
  };
  const keys = Object.keys(wilds.visits);
  if (keys.length > MAX_VISITS) {
    keys.sort((a, b) => (wilds.visits[a]?.lastDay ?? 0) - (wilds.visits[b]?.lastDay ?? 0));
    delete wilds.visits[keys[0]];
  }
}

function pickEncounterHero(state, anchorCityId, h) {
  const sim = ensureWorldSimState(state);
  const near = HERO_NPCS.filter((npc) => {
    const loc = Number(sim.npcLocations?.[npc.id] ?? sim.npcLocations?.[String(npc.id)] ?? npc.cityId ?? 0);
    return loc === Number(anchorCityId);
  });
  const pool = near.length > 0 ? near : HERO_NPCS;
  return pool[h % pool.length];
}

function buildStepEncounter(state, session) {
  const biome = BIOMES[session.biomeCode] || BIOMES.forest;
  const lair = session.lairId ? findWildLair(session.lairId) : null;
  const h = hash32(`wild_enc:${state?.meta?.seed ?? 1}:${state?.clock?.dayIndex ?? 0}:${session.targetKey}:${session.visitIndex}:${session.step}`);

  // Step 3 inside a lair is always the signature boss pack
  let kind = 'pack';
  if (lair && session.step >= 3) {
    kind = 'pack';
  } else if (session.step === 1) {
    const r = h % 100;
    kind = r < 45 ? 'pack' : r < 72 ? 'node' : r < 87 ? 'npc_passing' : 'npc_distress';
  } else if (session.step === 2) {
    const r = h % 100;
    kind = r < 50 ? 'pack' : r < 72 ? 'node' : r < 84 ? 'npc_passing' : 'npc_distress';
  } else {
    kind = (h % 100) < 75 ? 'pack' : 'node';
  }

  if (kind === 'npc_passing' || kind === 'npc_distress') {
    const hero = pickEncounterHero(state, session.anchorCityId, h);
    return {
      kind,
      heroId: hero.id,
      heroNameVi: hero.nameVi,
      resolved: false,
      guardianPending: false,
    };
  }
  if (kind === 'node') {
    const basePool = (lair ? biome.nodeDropIds : biomeOfCity(session.anchorCityId).nodeDropIds) || [5, 13];
    // Rare/epic/legendary treasures appear at higher danger or deeper steps, keeping danger 1 step 1 beginner-friendly.
    const rarePool = session.danger >= 4 ? [19, 36, 44, 55, 18, 9]
      : session.danger >= 3 ? [18, 9, 44, 55, 14, 15, 33]
        : (session.danger >= 2 || session.step >= 2) ? [14, 15, 33, 21, 51, 52, 53, 54]
          : [];
    const pool = (rarePool.length && (h % 100) < 40) ? rarePool : basePool;
    const itemId = pool[h % pool.length];
    return {
      kind: 'node',
      itemId,
      itemNameVi: findItem(itemId)?.nameVi || 'Linh vật',
      resolved: false,
      guardianPending: false,
    };
  }
  return {
    kind: 'pack',
    resolved: false,
    guardianPending: false,
  };
}

function addLootItem(loot, itemId, qty) {
  const id = Number(itemId);
  const count = Math.max(1, Math.trunc(Number(qty) || 1));
  const hit = loot.items.find((x) => Number(x.id) === id);
  if (hit) hit.qty += count;
  else loot.items.push({ id, qty: count });
}

function settleWildRewards(state, session, noteVi = '') {
  if (session.settled) {
    state.activeSession = null;
    return { message: noteVi || 'Chuyến dã ngoại đã kết toán.', daysAdvanced: 0 };
  }
  session.settled = true;
  const c = ensureCultivationState(state);
  const cityId = session.anchorCityId ?? state.player?.currentCityId ?? 1;
  const loot = session.loot || { cash: 0, exp: 0, items: [] };

  c.cultivationExp = clamp((c.cultivationExp || 0) + Math.round(loot.exp || 0), 0, 2500);
  syncSubStage(state, CULTIVATION_TIERS);
  const share = sharePartyLoot(state, loot.cash || 0, { isWin: session.kills?.length > 0 });
  if (share.cash > 0) {
    payLiquid(state, share.cash, 'WILD.LOOT', `Thu hoạch dã ngoại ${session.titleVi}`, 'world');
  }
  for (const it of loot.items || []) {
    addBagItem(state, cityId, it.id, it.qty);
  }
  const isLair = Boolean(session.lairId) || session.step >= 3;
  const drop = rollRecipeScrollDrop(state, {
    source: isLair ? 'wild_lair' : 'wild',
    sourceKey: `${session.targetKey}:${session.visitIndex}`,
    sourceTier: Math.max(0, (session.danger || 0) - 1),
    bonusPermille: Math.max(0, Math.min(350, session.maxScrollBonusPermille || 0)),
  });
  if ((session.maxRarityBonusPct || 0) >= 25
    && (hash32(`${state.meta?.seed ?? 1}:wild_iir:${session.targetKey}:${session.visitIndex}:${session.step}`) % 100) < Math.min(55, Math.round(session.maxRarityBonusPct * 0.4))) {
    const bonusIirEssence = (session.danger >= 4 || session.maxRarityBonusPct >= 80) ? 2 : 1;
    state.player.workshop = { ...(state.player.workshop || {}), artifactEssence: (Number(state.player.workshop?.artifactEssence) || 0) + bonusIirEssence };
    noteVi += `${noteVi ? ' · ' : ''}Cơ duyên +${bonusIirEssence} Khí Tinh Hoa`;
  }
  if ((session.danger || 0) >= 4 && (session.lairId || session.step >= 3)
    && hash32(`wild_longevity:${state.meta?.seed ?? 1}:${session.targetKey}:${session.visitIndex}`) % 100 < 10) {
    addBagItem(state, cityId, LONGEVITY_PILL_ID, 1);
  }
  c.experiencePoints = Math.min(100, (c.experiencePoints ?? 100) + 12);
  awardGuildXp(state, 'gatherer_guild', 18);
  if (session.kills?.length > 0) {
    awardGuildXp(state, 'forger_guild', 14);
  }
  state.activeSession = null;

  const itemLabels = (loot.items || []).map((it) => `${it.qty} ${findItem(it.id)?.nameVi || `#${it.id}`}`);
  const itemText = itemLabels.join(', ');
  logChronicle(
    state,
    `Dã ngoại ${session.titleVi}`,
    `Thu +${share.cash} linh thạch, +${Math.round(loot.exp || 0)} Tu Vi${itemText ? `, ${itemText}` : ''}.${noteVi ? ` ${noteVi}` : ''}`,
    cityId
  );
  return {
    message: `Kết thúc ${session.titleVi}.`,
    rewardVi: endingRewardVi({
      cash: share.cash,
      exp: Math.round(loot.exp || 0),
      itemLabels,
      shareNote: share.noteVi,
      extras: `${noteVi}${drop.noteVi ?? ''}`,
    }),
    daysAdvanced: 0,
  };
}

export function refreshWildView(state, session) {
  tidyCombatBeats(session);
  const enc = session.encounter || { kind: 'pack', resolved: false };
  session.foeSight = null;
  session.bagUses = listSessionConsumables(state);
  const elLabel = ELEMENT_LABELS_VI[session.biomeElement] || session.biomeElement;
  session.subtitleVi = `Nhịp ${session.step}/${session.totalSteps} · Hệ ${elLabel} · Nguy cơ ${session.danger}/5${session.lairNameVi ? ` · ${session.lairNameVi}` : ''}`;
  const power = computeCombatBreakdown(state, { withParty: true }).total;
  const threat = Math.max(1, session.threat + (session.step - 1) * 10);

  session.metrics = [
    bloodMetric(state),
    { label: 'Thế trận', value: `${power} đối ${threat}`, tone: power >= threat ? 'Positive' : 'Warning' },
  ];
  const lootItems = Array.isArray(session.loot?.items) ? session.loot.items : [];
  if ((session.loot?.cash || 0) > 0 || lootItems.length > 0) {
    session.metrics.push({ label: 'Chiến lợi phẩm', value: `${session.loot.cash} linh thạch`, tone: 'Positive' });
  }

  const choices = [];
  if (enc.resolved) {
    if (session.step < session.totalSteps) {
      choices.push({ commandId: 'wild:act:advance_deep', label: `Tiến sâu nhịp ${session.step + 1}`, desc: 'Nguy hiểm hơn nhưng rơi Yêu tài hiếm cao hơn.', tone: 'Primary', screenId: 'world.chronicle' });
    }
    choices.push({ commandId: 'wild:act:retreat', label: 'Thu Bảo Rút Lui', desc: 'Giữ trọn 100% Yêu tài, Tu Vi & linh thạch hiện có.', tone: session.step >= session.totalSteps ? 'Primary' : 'Secondary', screenId: 'world.chronicle' });
  } else if (enc.kind === 'pack' || enc.guardianPending) {
    choices.push(
      { commandId: 'wild:act:fight', label: 'Nghênh Chiến Bầy Quái', desc: 'Đánh trực diện.', tone: 'Primary', screenId: 'world.chronicle' },
      { commandId: 'wild:act:skill_strike', label: 'Dốc Linh Khí Đột Kích', desc: 'Tốn tối đa 12 linh khí để thêm lực.', tone: 'Primary', screenId: 'world.chronicle' },
      { commandId: 'wild:act:retreat', label: 'Rút Lui An Toàn', desc: 'Giữ chiến lợi phẩm hiện có.', tone: 'Secondary', screenId: 'world.chronicle' }
    );
  } else if (enc.kind === 'node') {
    const readiness = evaluateHarvestReadiness(state, enc.itemId);
    if (readiness.ready) {
      choices.push(
        { commandId: 'wild:act:gather_node', label: `Thu hái hoàn mỹ ${enc.itemNameVi}`, desc: 'Đủ dụng cụ & hộp ngọc: lấy nguyên vẹn 100%.', tone: 'Primary', screenId: 'world.chronicle' },
        { commandId: 'wild:act:bookmark_node', label: 'Đánh dấu mật tọa (30 ngày)', desc: 'Lưu vị trí để quay lại hoặc rao bán tin tức đấu giá.', tone: 'Secondary', screenId: 'world.chronicle' },
        { commandId: 'wild:act:retreat', label: 'Rút Lui', desc: 'Dừng chuyến này, giữ chiến lợi phẩm hiện tại.', tone: 'Secondary', screenId: 'world.chronicle' }
      );
    } else {
      session.narrativeVi = `Gặp ${enc.itemNameVi}! ${readiness.summaryVi} Có thể đánh dấu mật tọa quay lại sau hoặc rao bán tin tức đấu giá.`;
      choices.push(
        { commandId: 'wild:act:bookmark_node', label: 'Đánh dấu mật tọa (30 ngày)', desc: 'Khắc ngọc giản lưu vị trí; có thể rao bán tin đấu giá cho NPC!', tone: 'Primary', screenId: 'world.chronicle' },
        { commandId: 'wild:act:force_gather', label: 'Cưỡng ép hái tay không', desc: '35% giữ nguyên (+10 mệt), còn lại hao tổn thành mảnh vụn.', tone: 'Danger', screenId: 'world.chronicle' },
        { commandId: 'wild:act:retreat', label: 'Rút Lui', desc: 'Dừng chuyến này để chuẩn bị dao ngọc & hộp ngọc.', tone: 'Secondary', screenId: 'world.chronicle' }
      );
    }
  } else if (enc.kind === 'npc_passing') {
    choices.push(
      { commandId: 'wild:act:npc_chat', label: `Đàm đạo với ${enc.heroNameVi}`, desc: 'Tăng +6 giao tình, giảm mệt và tâm ma.', tone: 'Primary', screenId: 'world.chronicle' },
      { commandId: 'wild:act:npc_trade', label: 'Giao dịch dã ngoại', desc: 'Bán Yêu tài +15% giá hoặc mua 1 Hồi Nguyên Đan giảm giá (50 linh thạch).', tone: 'Secondary', screenId: 'world.chronicle' },
      { commandId: 'wild:act:retreat', label: 'Rút Lui', desc: 'Dừng chuyến này, giữ trọn chiến lợi phẩm.', tone: 'Secondary', screenId: 'world.chronicle' }
    );
  } else if (enc.kind === 'npc_distress') {
    choices.push(
      { commandId: 'wild:act:rescue_fight', label: `Giải vây ${enc.heroNameVi}`, desc: 'Đánh 1-vs-N cứu người: +14 giao tình, +15 ân tình, dư chấn nhân mạch.', tone: 'Primary', screenId: 'world.chronicle' },
      { commandId: 'wild:act:rescue_trap', label: 'Đặt trận / bẫy giải vây', desc: 'Tốn 10 linh khí (Trận/Phù Tu miễn giảm): -35% uy áp bầy yêu!', tone: 'Primary', screenId: 'world.chronicle' },
      { commandId: 'wild:act:rescue_ignore', label: 'Vét đồ rồi bỏ đi', desc: 'Nhặt nhanh linh thạch nhưng tổn hại âm đức và gây oán hận.', tone: 'Danger', screenId: 'world.chronicle' }
    );
  }
  session.choices = choices;
  const fighting = !enc.resolved && (enc.kind === 'pack' || enc.kind === 'npc_distress' || enc.guardianPending);
  if (fighting) {
    const sightThreat = Math.max(1, session.threat + (session.step - 1) * 10);
    const biome = BIOMES[session.biomeCode] || BIOMES.forest;
    const lair = session.lairId ? findWildLair(session.lairId) : null;
    const enemies = buildWildPack(state, {
      biomeInfo: { ...biome, element: session.biomeElement },
      lair,
      step: session.step,
      baseThreshold: sightThreat,
      seedSalt: `${session.targetKey}:${session.visitIndex}`,
    });
    const wildModSeed = `${state?.meta?.seed ?? 1}:wild:${session.targetKey}:${session.visitIndex}:${session.step}`;
    const monsterMods = rollMonsterMods({
      seed: wildModSeed,
      danger: session.danger,
      isBoss: enemies.some((enemy) => enemy.isBoss),
      isElite: enemies.some((enemy) => enemy.role === 'elite'),
    });
    const lootScaling = computeMonsterLootScaling(monsterMods, computeCombatAffixModifiers(state));
    const sight = buildFoeSight({
      enemies,
      defense: buildEnemyDefenseProfile({
        danger: session.danger,
        element: session.biomeElement || 'thổ',
        isBoss: enemies.some((enemy) => enemy.isBoss),
        monsterMods,
      }),
      threat: sightThreat,
      appraisalLevel: appraisalProgress(state).level,
      estimatePower: power,
      eyeOpened: computeTitleBonuses(state).appraisalCutPct > 0,
      titleVi: 'Bầy yêu',
      monsterMods,
      lootScaling,
    });
    sight.lines = sight.lines.filter((line) => !/^Hệ /.test(line) && !/^Uy áp /.test(line));
    session.foeSight = sight;
  }
}

function encounterNarrative(session) {
  const enc = session.encounter;
  if (enc.kind === 'node') {
    return `Giữa khe đá sâu phát hiện cụm ${enc.itemNameVi} đang phát linh quang yếu ớt.`;
  }
  if (enc.kind === 'npc_passing') {
    return `Trên lối mòn rừng núi, ngươi chạm mặt ${enc.heroNameVi} đang du hành qua đây.`;
  }
  if (enc.kind === 'npc_distress') {
    return `Tiếng binh khí vọng lại! ${enc.heroNameVi} đang bị một bầy yêu thú vây chặt trong hẻm núi!`;
  }
  return session.lairNameVi && session.step >= 3
    ? `Đã tới hang sâu ${session.lairNameVi}! Yêu Vương ${findWildLair(session.lairId)?.bossNameVi || ''} cùng bầy hộ vệ chặn đường!`
    : `Một bầy yêu thú ${BIOMES[session.biomeCode]?.nameVi || ''} xuất hiện chặn lối đi!`;
}

/** The wild site the player is standing at, or null inside the city walls. Old saves have no such field. */
/** Power needed at the first step of a trip into wilds of this danger level. */
export function wildThreat(danger) {
  return 24 + danger * 21;
}

export function currentWildSite(state) {
  const cityId = Number(state.player?.currentCityId);
  return cityId && Number(state.player?.wildSiteCityId) === cityId ? wildSiteOfCity(cityId) : null;
}

/** Back inside the walls; also called whenever the player leaves for another city. */
export function leaveWildSite(state) {
  if (state.player) delete state.player.wildSiteCityId;
}

function goToWildSite(state, cityIdRaw) {
  const city = findCity(Number(cityIdRaw));
  const site = wildSiteOfCity(city);
  if (!site) throw new SimError('wild.site', 'Không tìm thấy vùng hoang dã này.');
  if (Number(state.player?.currentCityId) !== city.id) throw new SimError('wild.site_far', `Hãy tới ${city.nameVi} trước rồi mới ra vùng hoang dã quanh đó.`);
  state.player.wildSiteCityId = city.id;
  return { message: `Đã ra ${site.nameVi} ngoài ${city.nameVi}. Bấm Thám hiểm để vào sâu.`, daysAdvanced: 0 };
}

export function enterWild(state, targetRaw = '') {
  ensureInteractiveState(state);
  if (state.activeSession) {
    throw new SimError('session.active', `Hãy hoàn tất '${state.activeSession.titleVi}' trước.`);
  }
  if ((state.player?.fatigue ?? 0) >= 90) throw new SimError('wild.fatigue', 'Mệt ≥90%, hãy nghỉ trước khi đi dã ngoại.');
  if ((state.player?.stamina ?? 0) < 10) throw new SimError('wild.stamina', 'Cần tối thiểu 10 thể lực để vào vùng hoang dã.');

  const raw = String(targetRaw || '').trim();
  let lair = null;
  let anchorCityId = state.player?.currentCityId ?? 1;

  if (raw.startsWith('lair:')) {
    lair = findWildLair(raw.slice(5));
    if (!lair) throw new SimError('wild.lair_not_found', 'Không tìm thấy hang ổ này.');
    const tier = state.cultivation?.realmTier ?? 0;
    if (tier < lair.minRealmTier) {
      const reqName = CULTIVATION_TIERS.find((t) => t.tier === lair.minRealmTier)?.nameVi ?? `bậc ${lair.minRealmTier}`;
      throw new SimError('wild.realm_locked', `${lair.nameVi} yêu cầu cảnh giới ${reqName}.`);
    }
    anchorCityId = lair.anchorCityId;
    discoverWildLair(state, lair.id);
  } else if (raw.startsWith('city:')) {
    const cid = Number(raw.slice(5));
    anchorCityId = Number.isInteger(cid) && findCity(cid) ? cid : (state.player?.currentCityId ?? 1);
  }

  const city = findCity(anchorCityId) ?? findCity(1);
  const biome = biomeOfCity(city);
  const targetKey = lair ? `lair:${lair.code}` : `city:${city.id}`;
  bumpDailyTrip(state, targetKey);
  const wilds = ensureWildState(state);
  const visitIndex = Math.max(0, Math.trunc(Number(wilds.visits[targetKey]?.n) || 0));
  recordVisit(state, targetKey);

  // Discover any signature lair anchored directly at this city when exploring its wilds
  for (const nearLair of WILD_LAIRS) {
    if (Number(nearLair.anchorCityId) === city.id) discoverWildLair(state, nearLair.id);
  }

  const danger = lair ? lair.danger : Math.max(1, city.dangerLevel ?? 1);
  const baseThreat = wildThreat(danger);
  const juice = consumeFarmJuiceForRun(state);
  const celestial = getCelestialMutation(state);
  const session = {
    kind: 'wild',
    targetKey,
    visitIndex,
    anchorCityId: city.id,
    biomeCode: lair?.biome || biome.code,
    biomeElement: lair?.element || biome.element,
    lairId: lair?.id ?? null,
    lairCode: lair?.code ?? null,
    lairNameVi: lair?.nameVi ?? '',
    titleVi: lair ? lair.nameVi : `${biome.quickLabelVi} · ${city.nameVi}`,
    subtitleVi: '',
    step: 1,
    juiceTier: juice.code, juiceExtraMods: juice.extraMods, juiceIiqPct: juice.iiqBonusPct, juiceIirPct: juice.iirBonusPct,
    celestialExtraMods: celestial.extraMods, celestialIiqPct: celestial.iiqBonusPct, celestialBonusDropId: celestial.bonusDropId,
    totalSteps: 3,
    danger,
    threat: baseThreat,
    loot: { cash: 0, exp: 0, items: [] },
    kills: [],
    encounter: null,
    settled: false,
    narrativeVi: '',
    log: [],
    beats: [],
    metrics: [],
    choices: [],
  };
  session.encounter = buildStepEncounter(state, session);
  session.narrativeVi = encounterNarrative(session);
  pushSessionBeat(session, {
    step: 1,
    phaseVi: 'Khởi Hành',
    actorVi: session.titleVi,
    tone: 'info',
    textVi: session.narrativeVi,
    deltaVi: `Hệ ${ELEMENT_LABELS_VI[session.biomeElement] || session.biomeElement} · Nguy cơ ${danger}/5`,
  });
  refreshWildView(state, session);
  if (!lair && city.id === Number(state.player?.currentCityId)) state.player.wildSiteCityId = city.id;
  state.activeSession = session;
  return { message: `Bước vào ${session.titleVi}!`, daysAdvanced: 0 };
}

function resolveWildPackCombat(state, session, { isSkillStrike = false, trapCutRatio = 0, bonusRescueHeroId = null } = {}) {
  advanceClockLocal(state, 1);
  const c = ensureCultivationState(state);
  const biome = BIOMES[session.biomeCode] || BIOMES.forest;
  const lair = session.lairId ? findWildLair(session.lairId) : null;
  let bonusPower = 0;

  if (isSkillStrike) {
    const spend = Math.min(12, c.spiritQi || 0);
    c.spiritQi = Math.max(0, (c.spiritQi || 0) - spend);
    bonusPower = spend >= 12 ? 18 : 8;
  }

  const daoEffect = applyDaoCombatTechnique(state);
  let baseThreshold = Math.max(1, session.threat + (session.step - 1) * 10 + (daoEffect?.threatDelta ?? 0));
  const fieldFormation = consumeFieldFormationForCombat(state);
  if (trapCutRatio > 0) baseThreshold = Math.max(1, Math.round(baseThreshold * (1 - trapCutRatio)));

  const enemies = buildWildPack(state, {
    biomeInfo: { ...biome, element: session.biomeElement },
    lair,
    step: session.step,
    baseThreshold,
    seedSalt: `${session.targetKey}:${session.visitIndex}`,
  });

  const autoSkill = selectCombatSkill(state, {
    contextKey: `wild:${session.targetKey}`,
    floor: session.step,
    preferredDaoTech: daoEffect ?? daoCombatTechnique(state),
    allowAuto: true,
    enemies,
  });
  const autoSkillBonus = autoSkill?.source === 'equipped_skill' ? (autoSkill.powerBonus ?? 0) : 0;
  const effectiveMode = autoSkill?.targeting && autoSkill.targeting !== 'none'
    ? autoSkill.targeting
    : (isSkillStrike ? 'aoe' : (daoEffect ? skillTargeting(`dao:${daoEffect.path}`) : 'none'));

  const tacticalCut = computeTacticalThresholdCut(enemies, {
    targetingMode: effectiveMode,
    effectMult: autoSkill?.effectMult ?? 1.0,
    guardCutRatio: autoSkill?.supportEffect?.guardCutRatio ?? 0,
  });
  const elemental = autoSkill?.element
    ? computeElementalMatchup(autoSkill.element, session.biomeElement, autoSkill.mastery?.rank ?? 1, buildMatchupOptions(autoSkill))
    : null;
  const elCut = computeElementalThresholdCut(baseThreshold, elemental);

  const tb = computeTitleBonuses(state);
  const resBonuses = computeResistanceBonuses(state);
  const lead = enemies.find((e) => e.isBoss) || enemies[0];
  const beastSupport = computeBeastTacticalSupport(state, {
    enemies: null,
    skillElement: autoSkill?.element ?? null,
    targetElement: session.biomeElement,
    baseThreshold,
  });
  const beastCut = resolveBeastThreatCut(beastSupport, baseThreshold, { isBoss: Boolean(lead?.isBoss) });
  beastSupport.cutAmount = beastCut;
  const resElementCut = Math.max(0, Math.trunc(Number(resBonuses.elementCuts?.[session.biomeElement]) || 0));
  const appraisalCut = tb.appraisalCutPct > 0 ? Math.round((baseThreshold * tb.appraisalCutPct) / 100) : 0;
  const formationThreshold = fieldFormation.active ? Math.max(1, Math.round(baseThreshold * (1 - fieldFormation.thresholdCutPct / 100))) : baseThreshold;
  const formationCut = baseThreshold - formationThreshold;
  const finalThreshold = Math.max(1, formationThreshold - tacticalCut.cut - elCut.cut - beastCut - resElementCut - appraisalCut);
  const flameBonus = state.player?.flameTrib ? (computeFlameCombatBonus(state, autoSkill?.element ?? null).combatBonus || 0) : 0;
  const preFightBase = computeCombatBreakdown(state, { withParty: true }).total;
  const myPower = preFightBase + bonusPower + (fieldFormation.active ? fieldFormation.combatBonus : 0) + (daoEffect?.powerDelta ?? 0) + autoSkillBonus + (beastSupport.synergyPower || 0) + flameBonus + roll(state, 1, 20);
  const wildModSeed = `${state?.meta?.seed ?? 1}:wild:${session.targetKey}:${session.visitIndex}:${session.step}`;
  const monsterMods = rollMonsterMods({
    seed: wildModSeed,
    danger: session.danger,
    isBoss: Boolean(lead?.isBoss),
    isElite: enemies.some((enemy) => enemy.role === 'elite'),
    ...(session.juiceExtraMods + session.celestialExtraMods > 0 ? { countOverride: Math.min(4, Math.floor(session.danger / 3) + (enemies.some((enemy) => enemy.role === 'elite') ? 1 : 0) + (Boolean(lead?.isBoss) ? 1 : 0) + session.juiceExtraMods + session.celestialExtraMods + (session.step >= 4 ? computePushDeeperScaling(session.step).extraMods : 0)) } : {}),
  });
  const playerAttackMods = computeCombatAffixModifiers(state);
  const baseLootScaling = computeMonsterLootScaling(monsterMods, playerAttackMods);
  const bonusIiq = (session.juiceIiqPct || 0) + (session.celestialIiqPct || 0);
  const lootScaling = { ...baseLootScaling, iiqPct: baseLootScaling.iiqPct + bonusIiq, quantityMult: Math.min(2.8, baseLootScaling.quantityMult + bonusIiq / 100) };
  const mitigation = resolveCombatMitigation({
    rawPlayerPower: myPower,
    rawEnemyThreat: finalThreshold,
    enemyDefense: buildEnemyDefenseProfile({ danger: session.danger, element: session.biomeElement || 'thổ', isBoss: Boolean(lead?.isBoss), monsterMods }),
    playerDefense: buildPlayerDefenseProfile(state, {
      targetElement: session.biomeElement || 'thổ',
      autoSkill,
      elemental,
      flameBonus,
      beastSupport,
      fieldFormation,
      armorGrade: state?.player?.artifacts?.grades?.armor ?? 0,
      isBoss: Boolean(lead?.isBoss),
    }),
    skillElement: autoSkill?.element ?? null,
    secondaryElement: autoSkill?.secondaryElement ?? null,
    attackMods: playerAttackMods,
    monsterMods,
  });
  const win = mitigation.win;
  const effectiveThreshold = mitigation.effectiveEnemyThreat;
  const heartDemonGain = applyFightHeartDemon(state, tb);

  const supportResult = autoSkill?.source === 'equipped_skill' ? applySupportSkillEffect(state, autoSkill) : null;
  const masteryUpdate = autoSkill?.source === 'equipped_skill' ? recordSkillUse(state, autoSkill.code, win ? 10 : 6) : null;

  const notes = [
    ...combatProgressNotes(masteryUpdate),
    supportResult?.summaryVi ? `Hộ thể: ${supportResult.summaryVi}` : '',
    fieldFormation.active && fieldFormation.nameVi ? fieldFormation.nameVi : '',
    beastSupport.synergyPower > 0 ? `Linh thú cộng hưởng +${beastSupport.synergyPower} lực` : '',
    beastCut > 0 ? `Linh thú kiềm chế -${beastCut} ngưỡng` : '',
    heartDemonGain > 0 ? `Sát nghiệp +${heartDemonGain} tâm ma` : '',
  ].filter(Boolean);
  const fightTail = notes.length ? ` ${notes.join(' · ')}` : '';

  const clash = buildCombatClash(state, {
    kind: 'wild',
    action: isSkillStrike ? 'skill' : 'fight',
    isSkillAction: isSkillStrike,
    floor: session.step,
    titleVi: session.titleVi,
    stanceLabelVi: isSkillStrike ? 'Dốc Linh Khí' : (trapCutRatio > 0 ? 'Trận Bẫy Giải Vây' : 'Nghênh Chiến'),
    enemyName: lead?.nameVi || 'Bầy yêu thú',
    enemyGlyph: lead?.glyph || '妖',
    playerPower: myPower,
    enemyPower: effectiveThreshold,
    baseEnemyPower: baseThreshold,
    win,
    daoEffect,
    autoSkill,
    enemies,
    tacticalCut,
    elemental,
    supportResult,
    masteryUpdate,
    beastSupport,
    mitigation,
  });

  if (!win) {
    let failFatigue = scaleDaoCombatFatigue(14, daoEffect, false);
    failFatigue = applyLoseFatigueCut(failFatigue, autoSkill);
    if (resBonuses.defeatFatigueCut > 0) failFatigue = Math.max(1, failFatigue - resBonuses.defeatFatigueCut);
    if (fieldFormation.active) failFatigue = Math.max(0, failFatigue - fieldFormation.defeatFatigueCut);
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, failFatigue));
    const staminaLoss = Math.max(1, Math.round(14 * (1 - Math.max(0, Math.min(45, Number(clash?.battleSim?.staminaMitigationPct) || 0)) / 100)));
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - staminaLoss);
    if (session.danger >= 3 && !fieldFormation.woundDowngrade) {
      resolveDefeatWound(state, 'minor', `bại trận tại ${session.titleVi}`);
    }
    const partyNote = riskCompanion(state, session.titleVi);
    recordResistanceXp(state, 'pain', 10);
    awardBeastBattleXp(state, { won: false });
    if (!fieldFormation.losslessRetreat) session.loot.cash = Math.round(session.loot.cash * (session.step >= 4 ? computePushDeeperScaling(session.step).lossLootPenalty : 0.6));
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Nhịp ${session.step} · Bại Trận`,
      actorVi: lead?.nameVi || 'Bầy yêu',
      tone: 'danger',
      textVi: fieldFormation.losslessRetreat ? `Bầy yêu phản công, ${fieldFormation.nameVi} che thân giúp ngươi rút lui vô tổn.` : 'Bầy yêu phản công ác liệt, buộc ngươi rút lui khẩn cấp.',
      deltaVi: combatBeatDelta({
        win: false,
        stamina: state.player.stamina,
        maxStamina: state.player.maxStamina,
        fatigue: failFatigue,
        notes,
      }),
    });
    const settled = settleWildRewards(state, session, `Bị đẩy lui.${partyNote}${fightTail}`);
    return { ...settled, clash };
  }

  // Victory! Record bestiary kills & drops
  state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, scaleDaoCombatFatigue(6, daoEffect, true)));
  state.player.stamina = Math.max(0, (state.player.stamina || 0) - 8);
  session.maxScrollBonusPermille = Math.max(session.maxScrollBonusPermille || 0, Math.round((lootScaling.scrollChanceMult - 1) * 1000));
  session.maxRarityBonusPct = Math.max(session.maxRarityBonusPct || 0, Math.round((lootScaling.rarityMult - 1) * 100));
  const pushScaling = computePushDeeperScaling(session.step);
  const cashGain = Math.round((24 + session.danger * 16 + session.step * 12) * (daoEffect?.extraCashMult ?? 1) * lootScaling.quantityMult * (pushScaling.chainMult || 1));
  const expGain = Math.round(12 + session.danger * 8 + session.step * 6);
  session.loot.cash += cashGain;
  session.loot.exp += expGain;
  if (monsterMods.count > 0) notes.push(`[${monsterMods.rarityVi} · Rơi ×${lootScaling.quantityMult.toFixed(2)}]`);
  if (monsterMods.rarity === 'rare' || monsterMods.rarity === 'ancient') {
    const sealDrop = grantSealDrop(state, `${state?.meta?.seed ?? 1}:wild:${session.id ?? session.step}:${state?.clock?.dayIndex ?? 0}`, { rarity: monsterMods.rarity, isBoss: false });
    if (sealDrop?.noteVi) notes.push(sealDrop.noteVi);
  }
  if (lootScaling.bonusEssence > 0) {
    state.player.workshop = { ...(state.player.workshop || {}), artifactEssence: (Number(state.player.workshop?.artifactEssence) || 0) + lootScaling.bonusEssence };
    notes.push(`+${lootScaling.bonusEssence} Khí Tinh Hoa`);
  }
  if (playerAttackMods.leechHpPct > 0) {
    const maxStamina = Math.max(1, Number(state.player?.maxStamina ?? 120));
    const curStamina = Math.max(0, Number(state.player?.stamina ?? maxStamina));
    const heal = Math.max(1, Math.round(mitigation.effectivePlayerDamage * playerAttackMods.leechHpPct / 100));
    const nextStamina = Math.min(maxStamina, curStamina + heal);
    state.player.stamina = nextStamina;
    if (typeof state.player?.hp === 'number') {
      const maxHp = Math.max(1, Number(state.player?.maxHp ?? maxStamina));
      state.player.hp = Math.min(maxHp, Math.max(0, state.player.hp) + heal);
    }
    if (nextStamina > curStamina) notes.push(`Hấp huyết +${nextStamina - curStamina}`);
  }
  if (playerAttackMods.qiOnKill > 0 && state.cultivation) {
    const maxQi = Math.max(1, Number(state.cultivation.maxSpiritQi ?? 30));
    const curQi = Math.max(0, Number(state.cultivation.spiritQi) || 0);
    const nextQi = Math.min(maxQi, curQi + playerAttackMods.qiOnKill);
    state.cultivation.spiritQi = nextQi;
    if (nextQi > curQi) notes.push(`+${nextQi - curQi} linh khí`);
  }

  for (const unit of enemies) {
    recordBestiaryKill(state, {
      code: unit.code,
      nameVi: unit.nameVi,
      glyph: unit.glyph,
      biome: unit.biome,
      element: unit.element,
      isBoss: unit.isBoss,
      count: 1,
    });
    session.kills.push(unit.nameVi);
  }

  const dropPool = lair?.dropIds || biomeOfCity(session.anchorCityId).primaryDropIds || [45, 46];
  const defaultDropId = dropPool[roll(state, 0, dropPool.length - 1)];
  const dropItemId = rollTargetFarmBias(state, { seedKey: wildModSeed, dropPool, defaultItemId: defaultDropId });
  const extraDrop = lootScaling.extraDropChance > 0 && ((hash32(`${wildModSeed}|extra_drop`) % 1000) / 1000) < lootScaling.extraDropChance ? 1 : 0;
  addLootItem(session.loot, dropItemId, (dropItemId === 55 ? 1 : (session.step >= 3 ? 2 : 1)) + extraDrop);
  const celestialDropId = session.celestialBonusDropId;
  if (celestialDropId && (hash32(`${wildModSeed}|celestial_drop`) % 100) < 12) addLootItem(session.loot, celestialDropId, 1);
  for (const rareId of [126, 129]) if ((hash32(`${wildModSeed}|rare_drop:${rareId}`) % 1000) < Math.round(lootScaling.extraDropChance * 1000)) addLootItem(session.loot, rareId, 1);
  const droppedNames = [findItem(dropItemId)?.nameVi || `#${dropItemId}`];
  if (extraDrop > 0) notes.push('Rơi thêm +1 yêu tài');
  const familyCode = lair?.familyCode ?? String(enemies[0]?.code).replace(/_(minion|elite|boss)$/, '');
  if (!MEATLESS_FAMILIES.has(familyCode)) {
    addLootItem(session.loot, 56, session.step >= 3 ? 2 : 1);
    droppedNames.push(findItem(56).nameVi);
  }

  if (lair && session.step >= 3) {
    addLootItem(session.loot, 55, 1); // King Beast Blood guaranteed from lair boss!
    droppedNames.push(findItem(55)?.nameVi || 'Vương Thú Tinh Huyết');
  }

  // Early manual drop chance on clearing Step 3
  if (session.step >= 3) {
    const manual = pickGateSkillDrop(state, { gateId: lair?.id || session.anchorCityId, rank: lair?.rank || 'E' });
    if (manual) {
      const learned = learnBasicSkill(state, manual.code, `Nhặt tại ${session.titleVi}`);
      if (learned.learned) droppedNames.push(`Bí kíp ${manual.nameVi}`);
    }
  }

  let rescueNote = '';
  if (bonusRescueHeroId) {
    const hero = HERO_NPCS.find((h) => h.id === Number(bonusRescueHeroId));
    if (hero) {
      if (!state.social) state.social = { affinity: {}, retainers: [], learnedSkills: [], equippedSkills: [], favors: {} };
      if (!state.social.affinity) state.social.affinity = {};
      if (!state.social.favors) state.social.favors = {};
      state.social.affinity[hero.id] = Math.min(100, (Number(state.social.affinity[hero.id]) || 0) + 14);
      state.social.favors[hero.id] = Math.min(200, (Number(state.social.favors[hero.id]) || 0) + 15);
      applyNpcRipple(state, hero.id, 14, `cứu thoát khỏi bầy yêu tại ${session.titleVi}`);
      recordNpcMemory(state, hero.id, 'wild_rescue', `Được ngươi giải vây khỏi bầy yêu tại ${session.titleVi}.`);
      session.loot.cash += 45;
      rescueNote = ` Đã cứu ${hero.nameVi} (+14 giao tình, +15 ân tình, +45 linh thạch)!`;
    }
  }

  awardBeastBattleXp(state, { won: true });
  const unlockedTitles = [...recordTitleProgress(state, 'wildWins', 1)];
  if (preFightBase < finalThreshold) unlockedTitles.push(...recordTitleProgress(state, 'underdogWins', 1));
  const biomeResKind = session.biomeCode === 'swamp' ? 'poison' : session.biomeCode === 'thunder' ? 'thunder' : null;
  if (biomeResKind) unlockedTitles.push(...(recordResistanceXp(state, biomeResKind, 8)?.newlyUnlockedTitles ?? []));
  unlockedTitles.push(...evaluateAndUnlockTitles(state));
  let beastNote = '';
  if (session.step >= 2) {
    const tame = recordTameableBeast(state, {
      sourceKey: `${session.targetKey}:${session.visitIndex}:${session.step}`,
      // Pack units carry `<family>_boss|_minion|_elite` (or the lair code); map back to the family.
      familyCode: lair?.familyCode && lead?.code === lair.code
        ? lair.familyCode
        : String(lead?.code ?? '').replace(/_(boss|minion|elite)$/, ''),
      biomeCode: session.biomeCode,
      element: session.biomeElement,
      isBoss: Boolean(lead?.isBoss),
      tameBonusPct: tb.tameBonusPct,
    });
    if (tame.egg) beastNote = ' Nhặt được một Linh thú noãn!';
    else if (tame.encountered) beastNote = ' Phát hiện dấu vết linh thú có thể kết khế!';
  }
  rescueNote += beastNote + formatUnlockedTitlesNote(unlockedTitles);

  session.encounter.resolved = true;
  session.encounter.guardianPending = false;
  pushSessionBeat(session, {
    step: session.step,
    phaseVi: `Nhịp ${session.step} · Thắng Trận`,
    actorVi: 'Ngươi',
    tone: 'positive',
    textVi: `Quét sạch ${enemies.length} yêu vật (${droppedNames.join(', ')}).${rescueNote}`,
    deltaVi: combatBeatDelta({
      win: true,
      stamina: state.player.stamina,
      maxStamina: state.player.maxStamina,
      notes,
    }),
  });

  if (session.step >= session.totalSteps) {
    const settled = settleWildRewards(state, session, `Đại thắng!${rescueNote}${fightTail}`);
    return { ...settled, daysAdvanced: 1, clash };
  }
  recordGearDeed(state, 'sword', { kind: 'battle', summary: `Thắng trận hoang dã tại ${session.titleVi}`, killDelta: enemies.length, battleDelta: 1 });
  refreshWildView(state, session);
  return { message: `Hạ gục bầy yêu nhịp ${session.step} (${droppedNames.join(', ')}).${rescueNote}${fightTail}`, daysAdvanced: 1, clash };
}

export function actWild(state, choiceKeyRaw) {
  ensureInteractiveState(state);
  const session = state.activeSession;
  if (!session || session.kind !== 'wild') throw new SimError('wild.none', 'Không có chuyến dã ngoại nào đang mở.');
  if (session.settled) throw new SimError('wild.settled', 'Chuyến dã ngoại này đã kết toán rồi.');
  const key = String(choiceKeyRaw || '').trim();
  const enc = session.encounter;

  if (key.startsWith('pill:')) {
    const used = useBagConsumable(state, key.slice(5));
    refreshWildView(state, session);
    return { message: used.message, daysAdvanced: 0 };
  }
  if (key === 'retreat') {
    return settleWildRewards(state, session, 'Chủ động thu bảo rời vùng hoang dã.');
  }
  if (key === 'advance_deep') {
    if (!enc.resolved) throw new SimError('wild.unresolved', 'Hãy giải quyết biến cố hiện tại trước khi đi tiếp.');
    if (session.step >= session.totalSteps) return settleWildRewards(state, session, 'Đã thám hiểm hết chuyến đi.');
    advanceClockLocal(state, 1);
    session.step += 1;
    session.encounter = buildStepEncounter(state, session);
    session.narrativeVi = encounterNarrative(session);
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: `Nhịp ${session.step}`,
      actorVi: session.titleVi,
      tone: 'info',
      textVi: session.narrativeVi,
      deltaVi: `Uy áp tăng dần`,
    });
    refreshWildView(state, session);
    return { message: `Tiến sâu tới nhịp ${session.step}/${session.totalSteps}.`, daysAdvanced: 1 };
  }

  if (key === 'fight' || key === 'skill_strike') {
    if (enc.resolved || (enc.kind !== 'pack' && !enc.guardianPending)) {
      throw new SimError('wild.invalid_choice', 'Hiện không có bầy quái để nghênh chiến.');
    }
    return resolveWildPackCombat(state, session, { isSkillStrike: key === 'skill_strike' });
  }

  if (key === 'bookmark_node') {
    if (enc.resolved || enc.kind !== 'node') throw new SimError('wild.invalid_choice', 'Không có mỏ linh liệu nào để đánh dấu.');
    const bm = bookmarkWildNode(state, { cityId: session.anchorCityId, biomeCode: session.biomeCode, itemId: enc.itemId });
    enc.resolved = true;
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: 'Khắc Mật Tọa',
      actorVi: 'Ngươi',
      tone: 'positive',
      textVi: bm.message,
      deltaVi: 'Hạn 30 ngày',
    });
    if (session.step >= session.totalSteps) return settleWildRewards(state, session, bm.message);
    refreshWildView(state, session);
    return { message: bm.message, daysAdvanced: 0 };
  }

  if (key === 'force_gather') {
    if (enc.resolved || enc.kind !== 'node') throw new SimError('wild.invalid_choice', 'Không có mỏ linh liệu nào để hái.');
    advanceClockLocal(state, 1);
    const res = forceHarvestNode(state, enc.itemId);
    enc.resolved = true;
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: 'Cưỡng Ép Hái',
      actorVi: 'Ngươi',
      tone: res.intact ? 'positive' : 'warn',
      textVi: res.message,
      deltaVi: res.intact ? 'May mắn!' : 'Hao tổn',
    });
    if (session.step >= session.totalSteps) return { ...settleWildRewards(state, session, res.message), daysAdvanced: 1 };
    refreshWildView(state, session);
    return { message: res.message, daysAdvanced: 1 };
  }

  if (key === 'gather_node') {
    if (enc.resolved || enc.kind !== 'node') throw new SimError('wild.invalid_choice', 'Không có mỏ linh liệu nào để thu thập.');
    const readiness = evaluateHarvestReadiness(state, enc.itemId);
    if (!readiness.ready) {
      throw new SimError('wild.tools_missing', `${readiness.summaryVi} Hãy đánh dấu mật tọa hoặc cưỡng ép hái tay không.`);
    }
    advanceClockLocal(state, 1);
    const gRank = getGuildRank(state, 'gatherer_guild');
    const bonus = (state.cultivation?.daoPath === 'beast' || gRank >= 2) ? 1 : 0;
    const qty = 1 + bonus;
    addLootItem(session.loot, enc.itemId, qty);
    if (session.danger >= 4 && hash32(`longevity:${state.meta?.seed ?? 1}:${session.targetKey}:${session.visitIndex}:${session.step}`) % 100 < 8) addLootItem(session.loot, LONGEVITY_PILL_ID, 1);
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 6);
    const guardianRoll = hash32(`guard:${state.meta?.seed ?? 1}:${session.targetKey}:${session.visitIndex}:${session.step}`) % 100;
    if (guardianRoll < 30) {
      enc.guardianPending = true;
      session.narrativeVi = `Đã thu ${qty} ${enc.itemNameVi}, nhưng mùi linh khí đánh thức bầy thú hộ mỏ!`;
      pushSessionBeat(session, {
        step: session.step,
        phaseVi: 'Thú Hộ Mỏ',
        actorVi: session.titleVi,
        tone: 'warn',
        textVi: session.narrativeVi,
        deltaVi: `+${qty} ${enc.itemNameVi}`,
      });
      refreshWildView(state, session);
      return { message: `Thu ${qty} ${enc.itemNameVi} — gặp thú hộ mỏ!`, daysAdvanced: 1 };
    }
    enc.resolved = true;
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: 'Thu Thập',
      actorVi: 'Ngươi',
      tone: 'positive',
      textVi: `Thu hoạch an toàn ${qty} ${enc.itemNameVi} nơi khe đá.`,
      deltaVi: `+${qty} ${enc.itemNameVi}`,
    });
    if (session.step >= session.totalSteps) return { ...settleWildRewards(state, session, 'Hoàn tất thu thập.'), daysAdvanced: 1 };
    refreshWildView(state, session);
    return { message: `Thu hoạch ${qty} ${enc.itemNameVi}!`, daysAdvanced: 1 };
  }

  if (key === 'npc_chat') {
    if (enc.resolved || enc.kind !== 'npc_passing') throw new SimError('wild.invalid_choice', 'Không có danh sĩ nào để đàm đạo.');
    if (!state.social) state.social = { affinity: {}, retainers: [], learnedSkills: [], equippedSkills: [], favors: {} };
    if (!state.social.affinity) state.social.affinity = {};
    const nextAff = Math.min(100, (Number(state.social.affinity[enc.heroId]) || 0) + 6);
    state.social.affinity[enc.heroId] = nextAff;
    state.player.stress = Math.max(0, (state.player.stress ?? 0) - 8);
    state.player.fatigue = Math.max(0, (state.player.fatigue ?? 0) - 4);
    enc.resolved = true;
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: 'Đàm Đạo',
      actorVi: enc.heroNameVi,
      tone: 'positive',
      textVi: `Cùng ${enc.heroNameVi} trao đổi tâm đắc giữa đường rừng.`,
      deltaVi: `Giao tình ${nextAff}/100 · -4 mệt`,
    });
    if (session.step >= session.totalSteps) return settleWildRewards(state, session, `Gặp ${enc.heroNameVi}.`);
    refreshWildView(state, session);
    return { message: `Đàm đạo cùng ${enc.heroNameVi} (+6 giao tình, -4 mệt).`, daysAdvanced: 0 };
  }

  if (key === 'npc_trade') {
    if (enc.resolved || enc.kind !== 'npc_passing') throw new SimError('wild.invalid_choice', 'Không có danh sĩ nào để giao dịch.');
    const cityId = session.anchorCityId;
    const trophyId = [55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45].find((id) => qtyAt(state, cityId, id) > 0);
    let msg = '';
    if (trophyId) {
      const it = findItem(trophyId);
      addBagItem(state, cityId, trophyId, -1);
      const gain = Math.round((it?.basePrice || 20) * 1.15);
      payLiquid(state, gain, 'WILD.NPC_TRADE', `Bán ${it?.nameVi} cho ${enc.heroNameVi}`, 'world');
      msg = `Bán 1 ${it?.nameVi} cho ${enc.heroNameVi} giá cao (+${gain} linh thạch).`;
    } else if ((state.ledger?.liquid ?? 0) >= 50) {
      chargeLiquid(state, 50, 'WILD.NPC_TRADE', `Mua Hồi Nguyên Đan từ ${enc.heroNameVi}`, 'world');
      addLootItem(session.loot, 11, 1);
      msg = `Mua 1 Hồi Nguyên Đan giảm giá (50 linh thạch) từ ${enc.heroNameVi}.`;
    } else {
      session.loot.cash += 12;
      msg = `${enc.heroNameVi} tặng 12 linh thạch lộ phí.`;
    }
    enc.resolved = true;
    pushSessionBeat(session, { step: session.step, phaseVi: 'Giao Dịch', actorVi: enc.heroNameVi, tone: 'info', textVi: msg, deltaVi: 'Hoàn tất' });
    if (session.step >= session.totalSteps) return settleWildRewards(state, session, msg);
    refreshWildView(state, session);
    return { message: msg, daysAdvanced: 0 };
  }

  if (key === 'rescue_fight' || key === 'rescue_trap') {
    if (enc.resolved || enc.kind !== 'npc_distress') throw new SimError('wild.invalid_choice', 'Không có cảnh giải cứu nào.');
    let trapCutRatio = 0;
    if (key === 'rescue_trap') {
      const c = ensureCultivationState(state);
      const cost = (c.daoPath === 'formation' || c.daoPath === 'talisman') ? 6 : 10;
      if ((c.spiritQi ?? 0) < cost) throw new SimError('wild.qi_low', `Cần ${cost} linh khí để bố trí trận bẫy.`);
      c.spiritQi -= cost;
      trapCutRatio = 0.35;
    }
    return resolveWildPackCombat(state, session, { trapCutRatio, bonusRescueHeroId: enc.heroId });
  }

  if (key === 'rescue_ignore') {
    if (enc.resolved || enc.kind !== 'npc_distress') throw new SimError('wild.invalid_choice', 'Lựa chọn không hợp lệ.');
    session.loot.cash += 40;
    addLootItem(session.loot, 45, 1);
    recordKarmaAction(state, { virtueDelta: -8, sinDelta: 6, delayDays: 5, reasonVi: `Bỏ mặc ${enc.heroNameVi} gặp nạn` });
    recordNpcMemory(state, enc.heroId, 'abandoned', `Từng bỏ mặc khi gặp nạn tại ${session.titleVi}.`);
    enc.resolved = true;
    pushSessionBeat(session, {
      step: session.step,
      phaseVi: 'Bỏ Mặc',
      actorVi: 'Ngươi',
      tone: 'danger',
      textVi: `Lén vét 40 linh thạch và 1 Yêu Bì rồi rút đi, bỏ mặc ${enc.heroNameVi}.`,
      deltaVi: '+40 linh thạch · -8 Thiện',
    });
    if (session.step >= session.totalSteps) return settleWildRewards(state, session, 'Rời đi với tiếng thở dài.');
    refreshWildView(state, session);
    return { message: `Vét nhanh +40 linh thạch & 1 Yêu Bì (âm đức -8).`, daysAdvanced: 0 };
  }

  throw new SimError('wild.choice', `Lựa chọn dã ngoại không hợp lệ: ${key}`);
}

export function previewWildCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'wild' && parts[1] === 'enter') {
    if (parts[2] === 'lair') {
      const lair = findWildLair(parts[3]);
      return lair ? `Tiến vào hang ổ ${lair.nameVi} (3 nhịp, boss ${lair.bossNameVi}, rơi Vương Thú Tinh Huyết).` : 'Tiến vào hang ổ hoang dã.';
    }
    const city = findCity(parts[3] || state.player?.currentCityId);
    const biome = biomeOfCity(city);
    return `Khám phá ${biome.quickLabelVi} quanh ${city?.nameVi ?? ''} (3 nhịp: bầy quái 1-vs-N, linh liệu, NPC gặp nạn).`;
  }
  if (parts[0] === 'wild' && parts[1] === 'site') return 'Ra vùng hoang dã ngay ngoài thành, không tốn ngày.';
  if (parts[0] === 'wild' && parts[1] === 'home') return 'Quay vào thành, không tốn ngày.';
  return 'Thực hiện hành động dã ngoại.';
}

export function executeWildCommand(state, commandId) {
  const parts = String(commandId || '').split(':');
  if (parts[0] === 'wild' && parts[1] === 'enter') {
    return enterWild(state, parts.slice(2).join(':'));
  }
  if (parts[0] === 'wild' && parts[1] === 'site') return goToWildSite(state, parts[2]);
  if (parts[0] === 'wild' && parts[1] === 'home') {
    leaveWildSite(state);
    return { message: `Đã về ${findCity(state.player?.currentCityId)?.nameVi ?? 'thành'}.`, daysAdvanced: 0 };
  }
  if (parts[0] === 'wild' && parts[1] === 'act') {
    return actWild(state, parts.slice(2).join(':'));
  }
  throw new SimError('wild.unknown', `Lệnh dã ngoại không hợp lệ: ${commandId}`);
}

export function getWildLairsMapData(state, { compact = false } = {}) {
  const wilds = ensureWildState(state);
  const discoveredSet = new Set(wilds.discoveredLairIds.map(Number));
  if (compact) {
    return WILD_LAIRS.map((l) => ({
      id: l.id,
      discovered: discoveredSet.has(l.id),
      clearedCount: Math.max(0, Math.trunc(Number(wilds.visits[`lair:${l.code}`]?.n) || 0)),
    }));
  }
  return WILD_LAIRS.map((l) => {
    const pos = wildLairWorldPosition(l);
    const anchor = findCity(l.anchorCityId);
    return {
      ...l,
      x: pos.x,
      y: pos.y,
      anchorCityNameVi: anchor?.nameVi ?? '',
      biomeNameVi: BIOMES[l.biome]?.nameVi ?? l.biome,
      elementLabelVi: ELEMENT_LABELS_VI[l.element] || l.element,
      dropNamesVi: l.dropIds.map((id) => findItem(id)?.nameVi).filter(Boolean),
      discovered: discoveredSet.has(l.id),
      clearedCount: Math.max(0, Math.trunc(Number(wilds.visits[`lair:${l.code}`]?.n) || 0)),
    };
  });
}

export function renderWildernessBestiarySections(state) {
  const wilds = ensureWildState(state);
  const discoveredSet = new Set(wilds.discoveredLairIds.map(Number));
  const tierIdx = state.cultivation?.realmTier ?? 0;

  const lairRows = WILD_LAIRS.map((l) => {
    const unlocked = tierIdx >= l.minRealmTier;
    const discovered = discoveredSet.has(l.id);
    const anchor = findCity(l.anchorCityId);
    const reqName = CULTIVATION_TIERS.find((t) => t.tier === l.minRealmTier)?.nameVi ?? 'Phàm Nhân';
    const cmds = (unlocked && discovered)
      ? [{ id: `wild:enter:lair:${l.code}`, label: 'Vào hang ổ', kind: 'Primary', requiresQuantity: false, hasPreview: true, cost: '3 nhịp' }]
      : [];
    return {
      key: `lair:${l.code}`,
      cells: [
        discovered ? l.nameVi : `${l.nameVi} (Chưa mở)`,
        BIOMES[l.biome]?.nameVi ?? l.biome,
        ELEMENT_LABELS_VI[l.element] || l.element,
        unlocked ? (anchor?.nameVi ?? '—') : `Cần ${reqName}`,
      ],
      commands: cmds,
      title: l.nameVi,
      art: l.familyCode,
      subtitle: `${l.bossNameVi} · ${anchor?.nameVi ?? ''}`,
      flag: discovered ? { text: 'Đã lộ', tone: 'good' } : { text: 'Trong sương', tone: 'warn' },
      details: [
        { label: 'Thủ lĩnh', value: l.bossNameVi },
        { label: 'Yêu tài rơi', value: l.dropIds.map((id) => findItem(id)?.nameVi).filter(Boolean).join(', ') },
        { label: 'Cảnh giới tối thiểu', value: reqName },
        { label: 'Mô tả', value: l.loreVi },
      ],
      rarityHint: l.danger >= 5 ? 'legendary' : l.danger >= 4 ? 'epic' : 'rare',
      isMuted: !discovered || !unlocked,
      focusWildLairId: discovered ? l.id : null,
      focusCityId: l.anchorCityId,
      tags: ['bestiary'],
    };
  });

  const bestiaryRows = MONSTER_FAMILIES.map((f) => {
    const kMin = wilds.bestiary[`${f.code}_minion`]?.kills ?? 0;
    const kEl = wilds.bestiary[`${f.code}_elite`]?.kills ?? 0;
    const kBoss = wilds.bestiary[`${f.code}_boss`]?.kills ?? 0;
    const total = kMin + kEl + kBoss;
    return {
      key: `family:${f.code}`,
      cells: [
        f.boss.nameVi,
        BIOMES[f.biome]?.nameVi ?? f.biome,
        ELEMENT_LABELS_VI[f.element] || f.element,
        total > 0 ? `Đã hạ ${total}` : 'Chưa gặp',
      ],
      commands: [],
      title: `${f.minion.nameVi} → ${f.elite.nameVi} → ${f.boss.nameVi}`,
      art: f.code,
      details: [
        { label: 'Yêu tài', value: f.dropIds.map((id) => findItem(id)?.nameVi).filter(Boolean).join(', ') },
        { label: 'Số lần tiêu diệt', value: `Lính ${kMin} · Tinh anh ${kEl} · Vương ${kBoss}` },
        { label: 'Mô tả', value: f.loreVi },
      ],
      rarityHint: total >= 5 ? 'epic' : total > 0 ? 'rare' : 'common',
      isMuted: total === 0,
      tags: ['bestiary'],
    };
  });

  const discoveredCount = WILD_LAIRS.filter((l) => discoveredSet.has(l.id)).length;
  const encounteredFamilies = bestiaryRows.filter((r) => !r.isMuted).length;

  return {
    discoveredCount,
    totalLairs: WILD_LAIRS.length,
    encounteredFamilies,
    totalFamilies: MONSTER_FAMILIES.length,
    lairsSection: {
      heading: `Hang Ổ Đặc Trưng (${discoveredCount}/${WILD_LAIRS.length})`,
      columns: ['Hang ổ', 'Địa hình', 'Hệ', 'Thành gần'],
      rows: lairRows,
      viewMode: 'DefaultTable',
    },
    bestiarySection: {
      heading: `Bách Khoa Yêu Quái (${encounteredFamilies}/${MONSTER_FAMILIES.length})`,
      columns: ['Họ quái', 'Địa hình', 'Hệ', 'Ghi chép'],
      rows: bestiaryRows,
      viewMode: 'DefaultTable',
    },
  };
}
