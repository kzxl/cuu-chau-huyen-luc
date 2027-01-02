/** Faction wars, rival merchants, rumors, karma resolution, grand calamities, and map travellers. */
import { CITIES, CONTINENTS, FACTIONS, ROUTES, citiesNear, continentOfCityId, findCity, findFaction, realmsNear } from '../../core/world-data.js';
import { createRng } from '../../core/rng.js';
import { formatDateShort } from '../../core/clock.js';
import { chargeLiquid, payLiquid } from '../../core/ledger.js';
import { SimError, ensureGuildAndFavorState, ensureWorldSimState } from '../../core/state.js';
import { assertCanActAtCity } from '../../core/presence-guards.js';
import { DAO_PATHS, HERO_NPCS, SUB_STAGE_NAMES, findHero } from '../character-data.js';
import { awardGuildXp } from '../guilds.js';
import { scaleFatigueGain } from '../constitutions.js';
import { propagateGrudgeRipple } from '../social-dynamics.js';
import { enrichRumorIntel, previewVerifyIntel, verifyIntelRumor } from '../black-market-intel.js';
import { biomeOfCity, buildWildPack } from '../bestiary-data.js';
import { findItem } from '../economy-data.js';
import {
  applySupportSkillEffect,
  buildCombatClash,
  buildEnemyDefenseProfile,
  buildMatchupOptions,
  buildPlayerDefenseProfile,
  computeElementalMatchup,
  computeElementalThresholdCut,
  computeTacticalThresholdCut,
  recordSkillUse,
  resolveCombatMitigation,
  selectCombatSkill,
} from '../combat-skills.js';

import {
  BLOCK_STRENGTH,
  CITY_MAX,
  CITY_MIN,
  MAX_ROAMING_HEROES,
  MAX_ROAMING_DYNAMIC,
  MAX_RUMORS,
  MAX_TICK_DAYS,
  MAX_TRAVELLERS,
  MAX_WARS,
  MORALE_MAX,
  MORALE_MIN,
  RIVAL_CASH_MAX,
  RIVAL_FAME_MAX,
  RIVAL_STEP_MILLI,
  RUMOR_KIND_LABEL,
  SHOCK_MAX,
  SHOCK_MIN,
  SPY_MAX_LEVEL,
  TREASURY_MAX,
  TROOP_MAX,
  TROOP_MIN,
  WAR_START_CHANCE,
  allocId,
  cityName,
  clampInt,
  currentDay,
  dateShort,
  ensureCollections,
  expireStale,
  factionName,
  int,
  isCityId,
  isNeighbor,
  neighborIds,
  openRng,
  ownerId,
  playerCityId,
  pushChronicle,
  pushRumor,
  recordKarmaAction,
  setMarketShock,
  statsOf,
} from './shared.js';
import { ensureNpcStates, isHeroDead, roamHeroes, simulateNpcs, stepTowardCity } from './npcs.js';
import { tickCraftGravity } from '../craft-renown.js';
import { reconcileNpcCrafting } from './npc-crafting.js';
import { reconcileNpcLegacies } from './npc-legacy.js';

/** War declarations are evaluated on absolute-day windows so tick size never changes cadence. */
export const WAR_WINDOW_DAYS = 5;
/** Monthly faction upkeep: troops and treasury regenerate from owned cities. */
export const FACTION_REGEN_DAYS = 30;
export const REGEN_TROOPS_PER_CITY = 120;
export const REGEN_TREASURY_PER_CITY = 180;
export const HERO_WAR_BONUS_EACH = 350;
export const HERO_WAR_BONUS_CAP = 1800;

/** Living heroes of `factionId` currently pursuing the 'war' goal. */
function heroWarCount(world, factionId) {
  if (!world?.npcStates) return 0;
  const faction = int(factionId, 0);
  let count = 0;
  for (const npc of HERO_NPCS) {
    if (int(npc.factionId, 0) !== faction || isHeroDead(world, npc.id)) continue;
    const st = world.npcStates[npc.id] ?? world.npcStates[String(npc.id)];
    if (st?.goal === 'war') count += 1;
  }
  return count;
}

export function sidePower(stats, rng, dayIndex, factionId, world = null) {
  const roll = rng.nextInt(0, 2000);
  const keyed = (roll + (dayIndex % 97) * 3 + int(factionId, 0) * 11) % 2001;
  const heroBonus = Math.min(HERO_WAR_BONUS_CAP, heroWarCount(world, factionId) * HERO_WAR_BONUS_EACH);
  return Math.trunc((stats.troops * (50 + stats.morale)) / 100) + keyed + heroBonus;
}

/** Replenish troops/treasury for factions that still hold cities; cityless factions stay broken. */
export function regenerateFactions(world, _dayIndex) {
  let regenerated = 0;
  for (const faction of FACTIONS) {
    const count = citiesOwnedBy(world, faction.id).length;
    if (count <= 0) continue;
    regenerated += 1;
    const stats = statsOf(world, faction.id);
    const morale = clampInt(stats.morale, MORALE_MIN, MORALE_MAX);
    // Morale scales troop recovery gently: 15 morale -> 0.93x, 100 morale -> 1.10x.
    const troopGain = Math.trunc((count * REGEN_TROOPS_PER_CITY * (90 + Math.trunc(morale / 5))) / 100);
    stats.troops = clampInt(int(stats.troops, TROOP_MIN) + troopGain, TROOP_MIN, TROOP_MAX);
    stats.treasury = clampInt(int(stats.treasury, 0) + count * REGEN_TREASURY_PER_CITY, 0, TREASURY_MAX);
  }
  return regenerated;
}

function resolveWars(state, world, rng, dayIndex) {
  const due = world.wars.filter((war) => int(war.resolveDay, dayIndex) <= dayIndex);
  if (!due.length) return;
  const dueIds = new Set(due.map((war) => war.id));
  for (const war of due) {
    const attacker = statsOf(world, war.attackerId);
    const defender = statsOf(world, war.defenderId);
    const attack = sidePower(attacker, rng, dayIndex, war.attackerId, world);
    const defense = sidePower(defender, rng, dayIndex, war.defenderId, world) + int(war.strength, 0) * 8;
    const targetId = int(war.targetCityId, 0);
    const attackerWon = attack > defense;
    const lossAttack = rng.nextInt(240, 900);
    const lossDefense = rng.nextInt(attackerWon ? 700 : 280, attackerWon ? 1800 : 900);
    attacker.troops = clampInt(attacker.troops - lossAttack, TROOP_MIN, TROOP_MAX);
    defender.troops = clampInt(defender.troops - lossDefense, TROOP_MIN, TROOP_MAX);
    attacker.treasury = clampInt(attacker.treasury - rng.nextInt(80, 320), 0, TREASURY_MAX);
    defender.treasury = clampInt(defender.treasury - rng.nextInt(60, 260), 0, TREASURY_MAX);
    attacker.morale = clampInt(attacker.morale + (attackerWon ? 4 : -6), MORALE_MIN, MORALE_MAX);
    defender.morale = clampInt(defender.morale + (attackerWon ? -8 : 5), MORALE_MIN, MORALE_MAX);
    const shockDelta = attackerWon ? rng.nextInt(90, 170) : rng.nextInt(40, 110);
    const winner = attackerWon ? factionName(war.attackerId) : factionName(war.defenderId);
    setMarketShock(
      state,
      targetId,
      shockDelta,
      attackerWon
        ? `${winner} chiếm linh mạch ${cityName(targetId)}, đan dược và pháp khí đội giá.`
        : `${winner} giữ được linh mạch ${cityName(targetId)}, phường thị vẫn chao vì khan đan dược.`,
      dayIndex + rng.nextInt(8, 16)
    );
    if (attackerWon && isCityId(targetId)) world.cityOwners[targetId] = int(war.attackerId, 0);
    pushChronicle(state, {
      dayIndex,
      dateShort: dateShort(dayIndex),
      title: attackerWon ? 'Linh mạch đổi chủ' : 'Linh mạch vẫn vững',
      narrative: attackerWon
        ? `${factionName(war.attackerId)} phá hộ sơn đại trận tại ${cityName(targetId)}. Linh mạch đổi chủ, kiếm quang còn vương trên mái điện.`
        : `${factionName(war.defenderId)} giữ được ${cityName(targetId)}. Tàn phù rơi đầy cửa bắc, nhưng linh mạch chưa đổi chủ.`,
      cityId: targetId,
      nameVi: cityName(targetId)
    });
  }
  world.wars = world.wars.filter((war) => !dueIds.has(war.id));
}

function citiesOwnedBy(world, factionId) {
  const ids = [];
  const faction = int(factionId, 0);
  for (let id = CITY_MIN; id <= CITY_MAX; id += 1) {
    if (ownerId(world, id) === faction) ids.push(id);
  }
  return ids;
}

function startWar(state, world, rng, dayIndex) {
  if (world.wars.length >= MAX_WARS) return;
  if (rng.next() >= WAR_START_CHANCE) return;
  const busyTargets = new Set(world.wars.map((war) => int(war.targetCityId, 0)));
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const attacker = rng.pick(FACTIONS);
    if (!attacker) return;
    const owned = citiesOwnedBy(world, attacker.id);
    if (!owned.length) continue;
    const fromCityId = owned[rng.nextInt(0, owned.length - 1)];
    const options = neighborIds(fromCityId).filter((id) => {
      const target = findCity(id);
      return target && !target.isStarterVillage && ownerId(world, id) !== attacker.id && !busyTargets.has(id);
    });
    if (!options.length) continue;
    const targetCityId = options[rng.nextInt(0, options.length - 1)];
    const defenderId = ownerId(world, targetCityId);
    if (!defenderId || defenderId === attacker.id) continue;
    const used = new Set(world.wars.map((war) => int(war.id, 0)));
    const id = allocId(world, 'nextWarId', used);
    const strength = rng.nextInt(28, 76);
    const resolveDay = dayIndex + rng.nextInt(8, 16);
    world.wars.push({
      id,
      attackerId: attacker.id,
      defenderId,
      fromCityId,
      targetCityId,
      startDay: dayIndex,
      resolveDay,
      strength
    });
    pushRumor(world, {
      dayIndex,
      cityId: targetCityId,
      kind: 'war',
      titleVi: `Linh mạch ${cityName(targetCityId)} bị tranh đoạt`,
      bodyVi: `${attacker.nameVi} đưa đệ tử từ ${cityName(fromCityId)} tới tranh linh mạch ${cityName(targetCityId)}. Đan dược, phù lục và pháp khí bắt đầu khan.`,
      impactHint: 'Giá phường thị có thể tăng cho đến khi phân định thắng bại.',
      expiresDay: resolveDay
    });
    return;
  }
}

function retargetRival(rival, rng, avoidId) {
  const here = int(rival.cityId, 1);
  const options = neighborIds(here).filter((id) => id !== int(avoidId, 0) && id !== here);
  const pool = options.length ? options : neighborIds(here).filter((id) => id !== here);
  if (!pool.length) {
    rival.progress = 0;
    return;
  }
  rival.targetCityId = pool[rng.nextInt(0, pool.length - 1)];
  rival.progress = 0;
}

function moveRivals(state, world, rng, dayIndex) {
  const rivals = [...world.rivals].sort((a, b) => int(a.id, 0) - int(b.id, 0));
  for (const rival of rivals) {
    if (!isCityId(rival.cityId)) rival.cityId = playerCityId(state);
    if (!isCityId(rival.targetCityId) || int(rival.targetCityId, 0) === int(rival.cityId, 0)) {
      retargetRival(rival, rng, 0);
    }
    let milli = Math.round(Number(rival.progress) * 1000);
    if (!Number.isFinite(milli)) milli = 0;
    milli += RIVAL_STEP_MILLI;
    let hops = 0;
    while (milli >= 1000 && hops < 3) {
      milli -= 1000;
      hops += 1;
      const arrivedId = int(rival.targetCityId, rival.cityId);
      const leftId = int(rival.cityId, arrivedId);
      rival.cityId = isCityId(arrivedId) ? arrivedId : leftId;
      rival.cash = clampInt(int(rival.cash, 0) + rng.nextInt(80, 280), 0, RIVAL_CASH_MAX);
      rival.fame = clampInt(int(rival.fame, 0) + rng.nextInt(5, 15), 0, RIVAL_FAME_MAX);
      retargetRival(rival, rng, leftId);
      if (rng.next() < 0.22 && isCityId(rival.cityId)) {
        const swing = rng.next() < 0.5 ? -1 : 1;
        const delta = swing * rng.nextInt(24, 70);
        setMarketShock(
          state,
          rival.cityId,
          delta,
          `${rival.guildVi || rival.nameVi} đổ hàng tại ${cityName(rival.cityId)}, giá chợ chao nhẹ.`,
          dayIndex + rng.nextInt(5, 10)
        );
      }
      if (!isNeighbor(rival.cityId, rival.targetCityId)) break;
    }
    rival.progress = clampInt(milli, 0, 999) / 1000;
    rival.cash = clampInt(rival.cash, 0, RIVAL_CASH_MAX);
    rival.fame = clampInt(rival.fame, 0, RIVAL_FAME_MAX);
  }
}


export function freshRumor(state, world, rng, dayIndex) {
  if (world.rumors.length >= MAX_RUMORS) return;
  const roll = rng.next();
  let kind = roll < 0.34 ? 'war' : roll < 0.67 ? 'price' : 'mystic';
  if (kind === 'war' && world.wars.length === 0) kind = 'price';
  const expiresDay = dayIndex + rng.nextInt(7, 14);
  if (kind === 'war') {
    const war = world.wars[rng.nextInt(0, world.wars.length - 1)];
    const entry = pushRumor(world, {
      dayIndex,
      cityId: war.targetCityId,
      kind,
      titleVi: `Kiếm quang hướng về ${cityName(war.targetCityId)}`,
      bodyVi: `${factionName(war.attackerId)} còn bày trận trên đường tới ${cityName(war.targetCityId)}. Ai chở hàng qua đó nên mang thêm hộ thân phù.`,
      impactHint: 'Đường gần nơi giao tranh thêm nguy hiểm, giá phường thị khó giảm.',
      expiresDay
    });
    if (entry) enrichRumorIntel(state, entry, rng);
    return;
  }
  if (kind === 'mystic') {
    const realms = realmsNear(playerCityId(state));
    const realm = realms[rng.nextInt(0, realms.length - 1)];
    const cityId = isCityId(realm.anchorCitadelId) ? realm.anchorCitadelId : 1;
    const entry = pushRumor(world, {
      dayIndex,
      cityId,
      kind,
      titleVi: `${realm.nameVi} lộ quang`,
      bodyVi: `${realm.loreVi} Khách hành hương đang tụ về ${cityName(cityId)}.`,
      impactHint: 'Dị tượng, không phải sóng giá thường.',
      expiresDay
    });
    if (entry) enrichRumorIntel(state, entry, rng);
    return;
  }
  const nearby = citiesNear(playerCityId(state));
  const city = nearby[rng.nextInt(0, nearby.length - 1)];
  const entry = pushRumor(world, {
    dayIndex,
    cityId: city.id,
    kind: 'price',
    titleVi: `Cơ hội giá tại ${city.nameVi}`,
    bodyVi: `${city.primarySpecialtyVi} ở ${city.nameVi} đang lệch nhịp vì linh chu đổi đường bay. Ai tới sớm còn kịp mua rẻ bán đắt.`,
    impactHint: 'Xem chợ trước khi phiên tan.',
    expiresDay
  });
  if (entry) enrichRumorIntel(state, entry, rng);
}

function resolveKarma(state, world, dayIndex) {
  const due = world.karma.seeds.filter((seed) => int(seed.resolveDay, dayIndex + 1) <= dayIndex);
  if (!due.length) return;
  const dueIds = new Set(due.map((seed) => seed.id));
  world.karma.seeds = world.karma.seeds.filter((seed) => !dueIds.has(seed.id));
  for (const seed of due) {
    const cash = clampInt(seed.rewardCash, -160, 160);
    const fameSwing = clampInt(seed.virtueDelta, -6, 8);
    if (cash > 0) {
      payLiquid(state, cash, 'KARMA.ECHO', `Quả báo hoàn trả: ${seed.reasonVi || 'nhân quả'}`, 'society');
    } else if (cash < 0) {
      const liquid = Math.max(0, int(state.ledger?.liquid, 0));
      const fine = Math.min(liquid, -cash);
      if (fine > 0) chargeLiquid(state, fine, 'KARMA.ECHO', `Quả báo đòi nợ: ${seed.reasonVi || 'ác nghiệp'}`, 'society');
    }
    if (state.player) state.player.fame = clampInt(int(state.player.fame, 0) + fameSwing, 0, 20000);
    const where = playerCityId(state);
    pushChronicle(state, {
      dayIndex,
      dateShort: dateShort(dayIndex),
      title: seed.kind === 'sin' ? 'Ác nghiệp gõ cửa' : 'Thiện căn hồi hưởng',
      narrative: `${seed.reasonVi || 'Việc cũ chưa khép.'} ${cash > 0 ? `Túi thêm ${cash} linh thạch.` : cash < 0 ? 'Linh thạch khuyết một góc.' : 'Danh tiếng khẽ đổi.'}`,
      cityId: where,
      nameVi: cityName(where)
    });
  }
}

function scrubWorld(world) {
  world.karma.virtue = clampInt(world.karma.virtue, 0, 100000);
  world.karma.sin = clampInt(world.karma.sin, 0, 100000);
  for (const faction of FACTIONS) statsOf(world, faction.id);
  for (const rival of world.rivals) {
    rival.cash = clampInt(rival.cash, 0, RIVAL_CASH_MAX);
    rival.fame = clampInt(rival.fame, 0, RIVAL_FAME_MAX);
    const milli = Math.round(Number(rival.progress) * 1000);
    rival.progress = clampInt(Number.isFinite(milli) ? milli : 0, 0, 999) / 1000;
  }
}


function tickGrandCalamity(state, world, rng, dayIndex) {
  if (world.grandCalamity && !world.grandCalamity.resolved) {
    if (dayIndex > int(world.grandCalamity.endDay, dayIndex)) {
      const cal = world.grandCalamity;
      const city = findCity(cal.cityId);
      const owner = ownerId(world, cal.cityId);
      const stats = statsOf(world, owner);
      stats.morale = clampInt(stats.morale - 15, MORALE_MIN, MORALE_MAX);
      setMarketShock(state, cal.cityId, 160, `Hậu quả ${cal.titleVi}: vật tư khan hiếm.`, dayIndex + 10);
      pushChronicle(state, {
        dayIndex,
        dateShort: dateShort(dayIndex),
        title: `${cal.titleVi} tàn phá`,
        narrative: `Cơn đại kiếp tại ${city?.nameVi ?? ''} qua đi nhưng để lại tổn thất lớn.`,
        cityId: cal.cityId,
        nameVi: city?.nameVi ?? ''
      });
      world.grandCalamity = null;
      world.nextCalamityDay = dayIndex + 65;
    }
    return;
  }
  if (dayIndex >= int(world.nextCalamityDay, dayIndex + 60)) {
    const isBeast = rng.next() < 0.5;
    const pool = citiesNear(playerCityId(state)).filter((c) => c.id >= 21);
    const targetCity = pool.length ? pool[rng.nextInt(0, pool.length - 1)] : CITIES[0];
    world.grandCalamity = {
      id: Math.max(1, int(world.nextCalamityId, 1)),
      kind: isBeast ? 'beast_tide' : 'demon_incursion',
      titleVi: isBeast ? `Thú Triều quanh ${targetCity.nameVi}` : `Ma Môn Xâm Lăng ${targetCity.nameVi}`,
      cityId: targetCity.id,
      startDay: dayIndex,
      endDay: dayIndex + 25,
      severity: isBeast ? 2 : 3,
      playerContribution: 0,
      resolved: false
    };
    world.nextCalamityId = Math.max(1, int(world.nextCalamityId, 1)) + 1;
    pushChronicle(state, {
      dayIndex,
      dateShort: dateShort(dayIndex),
      title: `Đại Kiếp: ${world.grandCalamity.titleVi}`,
      narrative: `Toàn cõi chấn động! Hãy ra tay trừ yêu, góp linh thạch hoặc gia cố hộ thành đại trận tại mục Thiên Cơ.`,
      cityId: targetCity.id,
      nameVi: targetCity.nameVi
    });
  }
}


export function supportGrandCalamity(state, modeRaw, options = {}) {
  const world = ensureCollections(state);
  const cal = world.grandCalamity;
  if (!cal || cal.resolved) throw new SimError('calamity.none', 'Hiện không có Đại Kiếp nào đang đe dọa Cửu Châu.');
  const mode = String(modeRaw || 'fight').trim();
  let contrib = 0;
  let note = '';
  let clash = null;
  let dropNote = '';
  if (mode === 'fight') {
    assertCanActAtCity(state, cal.cityId, cal.titleVi || 'Đại Kiếp', 'Trực tiếp trảm yêu');
    if ((state.player?.stamina ?? 0) < 18) throw new SimError('calamity.stamina', 'Cần 18 thể lực để ra tay trừ kiếp.');
    state.player.stamina = Math.max(0, (state.player.stamina || 0) - 18);
    state.player.fatigue = Math.min(100, (state.player.fatigue || 0) + scaleFatigueGain(state, 12));
    contrib = 35;
    note = 'Trực tiếp trảm yêu tuyến đầu';
    if (cal.kind === 'beast_tide') {
      const biome = biomeOfCity(cal.cityId);
      const baseThreshold = 52 + (cal.severity || 2) * 16;
      const enemies = buildWildPack(state, { biomeInfo: biome, step: 2, baseThreshold, seedSalt: `tide:${cal.id}:${cal.playerContribution}` });
      const autoSkill = selectCombatSkill(state, { contextKey: `tide:${cal.id}`, floor: 1, enemies });
      const autoSkillBonus = autoSkill?.source === 'equipped_skill' ? (autoSkill.powerBonus ?? 0) : 0;
      const tacticalCut = computeTacticalThresholdCut(enemies, { targetingMode: autoSkill?.targeting || 'none', effectMult: autoSkill?.effectMult ?? 1.0, guardCutRatio: autoSkill?.supportEffect?.guardCutRatio ?? 0 });
      const elemental = autoSkill?.element ? computeElementalMatchup(autoSkill.element, biome.element, autoSkill.mastery?.rank ?? 1, buildMatchupOptions(autoSkill)) : null;
      const elCut = computeElementalThresholdCut(baseThreshold, elemental);
      const threshold = Math.max(1, baseThreshold - tacticalCut.cut - elCut.cut);
      const baseCombatPower = typeof options.combatPower === 'number'
        ? options.combatPower
        : ((state.player?.attributes?.war ?? 50) + ((state.cultivation?.realmTier ?? 0) * 14) + (Math.min(5, state.social?.learnedSkills?.length ?? 0) * 6));
      const flameBonus = typeof options.flameBonusFn === 'function' ? (options.flameBonusFn(autoSkill?.element ?? null) || 0) : 0;
      const playerPower = baseCombatPower + autoSkillBonus + flameBonus;
      const mitigation = resolveCombatMitigation({
        rawPlayerPower: playerPower,
        rawEnemyThreat: threshold,
        enemyDefense: buildEnemyDefenseProfile({ danger: Math.max(2, cal.severity || 2), element: biome.element || 'thổ', isBoss: true }),
        playerDefense: buildPlayerDefenseProfile(state, { targetElement: biome.element || 'thổ', autoSkill, elemental, flameBonus, armorGrade: state?.player?.artifacts?.grades?.armor ?? 0, isBoss: true }),
        skillElement: autoSkill?.element ?? null,
        secondaryElement: autoSkill?.secondaryElement ?? null,
      });
      const win = mitigation.win;
      const supportResult = autoSkill?.source === 'equipped_skill' ? applySupportSkillEffect(state, autoSkill) : null;
      const masteryUpdate = autoSkill?.source === 'equipped_skill' ? recordSkillUse(state, autoSkill.code, win ? 12 : 6) : null;
      const lead = enemies.find((e) => e.isBoss) || enemies[0];
      clash = buildCombatClash(state, {
        kind: 'calamity',
        action: 'fight',
        isSkillAction: Boolean(autoSkill),
        floor: 1,
        titleVi: cal.titleVi,
        stanceLabelVi: 'Đẩy Lùi Thú Triều',
        enemyName: lead?.nameVi || 'Tiên phong Thú Triều',
        enemyGlyph: lead?.glyph || '獸',
        playerPower,
        enemyPower: mitigation.effectiveEnemyThreat,
        baseEnemyPower: baseThreshold,
        win,
        autoSkill,
        enemies,
        tacticalCut,
        elemental,
        supportResult,
        masteryUpdate,
        mitigation,
      });
      if (win) {
        contrib += 10;
        const partId = biome.primaryDropIds?.[0] ?? 45;
        const cid = state.player?.currentCityId ?? cal.cityId;
        state.bag ??= {};
        state.bag[cid] ??= {};
        state.bag[cid][partId] = (state.bag[cid][partId] ?? 0) + 1;
        dropNote = ` Thu +1 ${findItem(partId)?.nameVi || 'Yêu tài'}!`;
      }
    }
  } else if (mode === 'supply') {
    chargeLiquid(state, 180, 'CALAMITY.SUPPLY', `Góp linh thạch chống ${cal.titleVi}`, 'world');
    contrib = 30;
    note = 'Góp 180 linh thạch';
  } else if (mode === 'ward') {
    const c = state.cultivation || {};
    if ((c.spiritQi || 0) < 20) throw new SimError('calamity.qi', 'Cần 20 linh khí để gia cố đại trận hộ thành.');
    c.spiritQi -= 20;
    contrib = 35;
    note = 'Dẫn 20 linh khí gia cố hộ trận';
  } else {
    throw new SimError('calamity.mode', 'Chỉ chọn fight, supply hoặc ward.');
  }

  cal.playerContribution = clampInt(int(cal.playerContribution, 0) + contrib, 0, 100);
  state.player.fame = clampInt(int(state.player.fame, 0) + 18, 0, 99999);
  if (state.court) state.court.merit = int(state.court.merit, 0) + 20;
  awardGuildXp(state, mode === 'ward' ? 'formation_guild' : mode === 'supply' ? 'alchemist_guild' : 'forger_guild', 25);
  recordKarmaAction(state, { virtueDelta: 10, delayDays: 6, reasonVi: `${note} trước ${cal.titleVi}` });

  if (cal.playerContribution >= 100) {
    cal.resolved = true;
    payLiquid(state, 500, 'CALAMITY.REWARD', `Đại thưởng đẩy lùi ${cal.titleVi}`, 'world');
    state.player.fame = clampInt(int(state.player.fame, 0) + 80, 0, 99999);
    world.nextCalamityDay = currentDay(state) + 75;
    pushChronicle(state, {
      dayIndex: currentDay(state),
      dateShort: dateShort(currentDay(state)),
      title: `Đẩy lùi ${cal.titleVi}!`,
      narrative: `Bạn lập công đầu dẹp yên đại kiếp! Nhận thưởng 500 linh thạch & +80 Danh Vọng!`,
      cityId: cal.cityId,
      nameVi: cityName(cal.cityId)
    });
    return {
      message: `${note}! Đẩy lùi hoàn toàn ${cal.titleVi}! Nhận thưởng 500 linh thạch, +80 Danh vọng & +20 Công đức!${dropNote}`,
      daysAdvanced: 1,
      ...(clash ? { clash } : {}),
    };
  }
  return {
    message: `${note}! Tiến độ đẩy lùi ${cal.titleVi}: ${cal.playerContribution}/100 (+18 Danh, +20 Công đức, +10 Thiện duyên).${dropNote}`,
    daysAdvanced: 1,
    ...(clash ? { clash } : {}),
  };
}

function stepDay(state, world, rng, dayIndex) {
  expireStale(state, world, dayIndex);
  resolveWars(state, world, rng, dayIndex);
  if (dayIndex % FACTION_REGEN_DAYS === 0) regenerateFactions(world, dayIndex);
  if (dayIndex % WAR_WINDOW_DAYS === 0) startWar(state, world, rng, dayIndex);
  moveRivals(state, world, rng, dayIndex);
  roamHeroes(state, world, rng, dayIndex);
  simulateNpcs(state, world, rng, dayIndex);
  reconcileNpcCrafting(state, dayIndex);
  reconcileNpcLegacies(state, dayIndex);
  tickCraftGravity(state);
  tickGrandCalamity(state, world, rng, dayIndex);
  if (world.rumors.length < MAX_RUMORS && rng.next() < 0.34) freshRumor(state, world, rng, dayIndex);
  resolveKarma(state, world, dayIndex);
  scrubWorld(world);
  world.lastSimDay = dayIndex;
}

export function getCityOwnerFaction(state, cityId) {
  const world = ensureCollections(state);
  return findFaction(ownerId(world, cityId));
}

export function getActiveRouteHazard(state, fromId, toId) {
  const world = ensureCollections(state);
  const left = int(fromId, 0);
  const right = int(toId, 0);
  let strongest = null;
  for (const war of world.wars) {
    const target = int(war.targetCityId, 0);
    const origin = int(war.fromCityId, 0);
    const targetsEnd = target === left || target === right;
    const marchesEdge = (origin === left && target === right) || (origin === right && target === left);
    if (!targetsEnd && !marchesEdge) continue;
    if (!strongest || int(war.strength, 0) > int(strongest.strength, 0)) strongest = war;
  }
  if (!strongest) return { dangerDelta: 0, blockedReasonVi: '' };
  const strength = int(strongest.strength, 0);
  const dangerDelta = strength >= 50 ? 2 : 1;
  const place = cityName(strongest.targetCityId);
  if (strength >= BLOCK_STRENGTH) {
    return {
      dangerDelta: 2,
      blockedReasonVi: `Phong tỏa: hộ sơn đại trận khóa lối quanh ${place}. Đoàn xe không vượt được cho đến khi giao tranh lắng xuống.`
    };
  }
  return {
    dangerDelta,
    blockedReasonVi: `Cảnh báo: tông môn đang tranh linh mạch ở ${place}, sát khí trên đường tăng thêm.`
  };
}


function clampProgress(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0.35;
  if (number < 0) return 0;
  if (number > 1) return 1;
  return number;
}

function pushTraveller(list, entry) {
  if (list.length >= MAX_TRAVELLERS) return;
  const idStr = entry?.id == null ? '' : String(entry.id).trim();
  if (!idStr || idStr.includes('undefined') || idStr.includes('NaN')) return;
  const fromId = int(entry.fromId, 0);
  const toId = int(entry.toId, 0);
  if (!isCityId(fromId) || !isCityId(toId) || fromId === toId) return;
  list.push({
    id: idStr,
    kind: entry.kind,
    labelVi: String(entry.labelVi || 'Lữ khách'),
    fromId,
    toId,
    progress: clampProgress(entry.progress),
    color: String(entry.color || '#9a8f80')
  });
}

export function buildMapTravellers(state) {
  const world = state?.worldSim && typeof state.worldSim === 'object' ? state.worldSim : {};
  const dayIndex = currentDay(state);
  const travellers = [];
  for (const war of (Array.isArray(world.wars) ? world.wars : [])) {
    const warId = int(war?.id, 0);
    if (warId <= 0) continue;
    const span = Math.max(1, int(war.resolveDay, dayIndex) - int(war.startDay, dayIndex));
    const gone = dayIndex - int(war.startDay, dayIndex);
    pushTraveller(travellers, {
      id: `army:${warId}`,
      kind: 'army',
      labelVi: `${factionName(war.attackerId)} tranh linh mạch ${cityName(war.targetCityId)}`,
      fromId: war.fromCityId,
      toId: war.targetCityId,
      progress: gone / span,
      color: findFaction(war.attackerId)?.color || '#9a8f80'
    });
  }
  for (const rival of (Array.isArray(world.rivals) ? world.rivals : [])) {
    const rivalId = int(rival?.id, 0);
    if (rivalId <= 0) continue;
    pushTraveller(travellers, {
      id: `rival:${rivalId}`,
      kind: 'rival',
      labelVi: `${rival.nameVi || 'Thương hội'} · ${rival.guildVi || 'linh lộ'}`,
      fromId: rival.cityId,
      toId: rival.targetCityId,
      progress: rival.progress,
      color: '#c99a2e'
    });
  }
  const caravans = Array.isArray(state?.caravans) ? state.caravans : [];
  for (const caravan of caravans) {
    const status = String(caravan?.status ?? 'enroute');
    if (status !== 'enroute' && status !== 'active') continue;
    const cid = int(caravan?.id, travellers.length + 1);
    const depart = int(caravan.departDayIndex, dayIndex);
    const arrive = int(caravan.arriveDayIndex, depart + 1);
    const span = Math.max(1, arrive - depart);
    pushTraveller(travellers, {
      id: `caravan:${cid}`,
      kind: 'caravan',
      labelVi: `Linh chu ${cid}`.trim(),
      fromId: caravan.fromCityId,
      toId: caravan.toCityId,
      progress: (dayIndex - depart) / span,
      color: '#2f7d57'
    });
  }
  let nemesisCount = 0;
  for (const nemesisId of (world.nemesisIds || [])) {
    if (nemesisCount >= 2) break;
    const npc = findHero(nemesisId);
    if (!npc) continue;
    const fromId = isCityId(world.npcLocations?.[npc.id]) ? int(world.npcLocations[npc.id], npc.cityId || 1) : (npc.cityId || 1);
    const toId = playerCityId(state) !== fromId ? stepTowardCity(fromId, playerCityId(state)) : (neighborIds(fromId)[0] || 1);
    pushTraveller(travellers, {
      id: `nemesis:${npc.id}`,
      kind: 'nemesis',
      labelVi: `${npc.nameVi} (Tử Địch)`,
      fromId,
      toId,
      progress: ((dayIndex * 23 + npc.id * 11) % 80 + 10) / 100,
      color: '#b83227'
    });
    nemesisCount += 1;
  }
  let roaming = 0;
  for (const npc of HERO_NPCS) {
    if (roaming >= MAX_ROAMING_HEROES) break;
    if ((world.nemesisIds || []).includes(npc.id)) continue;
    const home = isCityId(npc.cityId) ? npc.cityId : 1;
    const fromId = isCityId(world.npcLocations?.[npc.id]) ? int(world.npcLocations[npc.id], home) : home;
    const neighbors = neighborIds(fromId);
    const toId = neighbors.length ? neighbors[(npc.id + dayIndex) % neighbors.length] : (fromId === 1 ? 2 : 1);
    pushTraveller(travellers, {
      id: `npc:${npc.id}`,
      kind: 'npc',
      labelVi: npc.nameVi,
      fromId,
      toId,
      progress: ((dayIndex * 17 + npc.id * 13) % 90 + 5) / 100,
      color: '#6f5d78'
    });
    roaming += 1;
  }
  let seekers = 0;
  for (const npc of HERO_NPCS) {
    if (seekers >= 3) break;
    const st = world.npcStates?.[npc.id] ?? world.npcStates?.[String(npc.id)];
    if (st?.goal !== 'seek_craft') continue;
    const home = isCityId(npc.cityId) ? npc.cityId : 1;
    const fromId = isCityId(world.npcLocations?.[npc.id]) ? int(world.npcLocations[npc.id], home) : home;
    pushTraveller(travellers, { id: `seeker:${npc.id}`, kind: 'seeker', labelVi: `${npc.nameVi} · Cầu Nghệ`, fromId, toId: st.goalTargetId, progress: 0.5, color: '#c18b45' });
    seekers += 1;
  }
  const overseasCodes = CONTINENTS.filter((c) => c.code !== 'central_earth').map((c) => c.code);
  const orderedCodes = [...overseasCodes, 'central_earth'];
  if (Array.isArray(world.dynamicNpcs) && world.dynamicNpcs.some((n) => n?.alive)) {
    const buckets = new Map(orderedCodes.map((code) => [code, []]));
    for (const npc of world.dynamicNpcs) {
      if (!npc?.alive || !isCityId(int(npc.cityId, 0))) continue;
      const code = continentOfCityId(int(npc.cityId, 0));
      if (buckets.has(code)) buckets.get(code).push(npc);
    }
    const usedIds = new Set();
    let emitted = 0;
    let round = 0;
    while (emitted < MAX_ROAMING_DYNAMIC && travellers.length < MAX_TRAVELLERS) {
      let pickedThisRound = false;
      for (const code of orderedCodes) {
        if (emitted >= MAX_ROAMING_DYNAMIC || travellers.length >= MAX_TRAVELLERS) break;
        const bucket = buckets.get(code);
        if (!bucket.length) continue;
        let npc;
        for (let offset = 0; offset < bucket.length; offset += 1) {
          const candidate = bucket[(dayIndex + round + offset) % bucket.length];
          if (usedIds.has(candidate.id)) continue;
          npc = candidate;
          break;
        }
        if (!npc) continue;
        usedIds.add(npc.id);
        pickedThisRound = true;
        const fromId = int(npc.cityId, 0);
        const neighbors = neighborIds(fromId);
        if (!neighbors.length) continue;
        const toId = neighbors[(npc.id + dayIndex) % neighbors.length];
        pushTraveller(travellers, { id: `dyn:${npc.id}`, kind: 'npc', labelVi: npc.sectRole ? npc.nameVi : `${npc.nameVi} · Tán tu`, fromId, toId, progress: ((dayIndex * 19 + npc.id * 7) % 86 + 7) / 100, color: (int(npc.factionId, 0) > 0 ? findFaction(int(npc.factionId, 0))?.color : null) || '#6f5d78' });
        emitted += 1;
      }
      if (!pickedThisRound) break;
      round += 1;
    }
  } else {
    for (const [idx, cont] of CONTINENTS.filter((c) => c.code !== 'central_earth').entries()) {
      if (travellers.length >= MAX_TRAVELLERS) break;
      const contCities = CITIES.filter((c) => c.continent === cont.code && neighborIds(c.id).length > 0);
      if (!contCities.length) continue;
      const fromCity = contCities[(dayIndex + idx * 3) % contCities.length];
      const neighbors = neighborIds(fromCity.id);
      const toId = neighbors[(dayIndex + idx) % neighbors.length];
      pushTraveller(travellers, { id: `wander:${cont.code}`, kind: 'npc', labelVi: `Tán tu ${cont.nameVi}`, fromId: fromCity.id, toId, progress: ((dayIndex * 13 + idx * 29) % 82 + 9) / 100, color: '#6f5d78' });
    }
  }
  return travellers;
}

export function tickLivingWorld(state, days) {
  const world = ensureCollections(state);
  const requested = clampInt(days, 0, MAX_TICK_DAYS * 10);
  const rng = openRng(state);
  let simulated = 0;
  if (requested > 0) {
    const clockDay = state.clock && state.clock.dayIndex != null ? int(state.clock.dayIndex, world.lastSimDay) : null;
    const origin = int(world.lastSimDay, clockDay ?? 0);
    const catchUp = clockDay != null && clockDay > origin ? clockDay - origin : 0;
    simulated = clampInt(Math.max(requested, catchUp), 1, MAX_TICK_DAYS * 10);
    for (let chunkStart = 0; chunkStart < simulated; chunkStart += MAX_TICK_DAYS) {
      const chunkDays = Math.min(MAX_TICK_DAYS, simulated - chunkStart);
      for (let step = 1; step <= chunkDays; step += 1) stepDay(state, world, rng, origin + chunkStart + step);
    }
  }
  state.rngState = rng.getSeed() >>> 0;
  return { daysAdvanced: simulated };
}

