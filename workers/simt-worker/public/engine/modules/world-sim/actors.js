import { HERO_NPCS } from '../character-data.js';

export const DYNAMIC_ID_BASE = 10001;

function dto(state, actor, kind) {
  const id = Number(actor?.id);
  const st = kind === 'hero'
    ? state?.worldSim?.npcStates?.[id] ?? state?.worldSim?.npcStates?.[String(id)]
    : actor;
  const alive = st?.alive !== false && st?.dead !== true;
  return {
    id,
    kind,
    nameVi: actor?.nameVi ?? '',
    cityId: kind === 'hero'
      ? state?.worldSim?.npcLocations?.[id] ?? actor?.cityId ?? null
      : actor?.cityId ?? actor?.locationCityId ?? null,
    alive,
    realmTier: Number(st?.realmTier ?? st?.tier ?? actor?.realmTier ?? actor?.tier ?? 0),
    daoPath: st?.daoPath ?? actor?.daoPath ?? null,
    factionId: Number(st?.factionId ?? actor?.factionId ?? 0),
    role: st?.sectRole ?? st?.role ?? actor?.sectRole ?? actor?.role ?? null,
    goal: st?.goal ?? actor?.goal ?? null,
    goalTargetId: st?.goalTargetId ?? actor?.goalTargetId ?? null,
    craftDiscipline: st?.craftDiscipline ?? actor?.craftDiscipline ?? null,
  };
}

export function listWorldActors(state, { includeDead = false, kind = 'all', cityId = null, factionId = null, goal = null } = {}) {
  const heroes = kind === 'dynamic' ? [] : HERO_NPCS.map((hero) => dto(state, hero, 'hero'));
  const dynamic = kind === 'hero' ? [] : (Array.isArray(state?.worldSim?.dynamicNpcs) ? state.worldSim.dynamicNpcs : [])
    .filter((npc) => Number(npc?.id) >= DYNAMIC_ID_BASE).map((npc) => dto(state, npc, 'dynamic'));
  return [...heroes, ...dynamic].filter((actor) =>
    (includeDead || actor.alive) &&
    (cityId == null || Number(actor.cityId) === Number(cityId)) &&
    (factionId == null || Number(actor.factionId) === Number(factionId)) &&
    (goal == null || actor.goal === goal));
}

export function getActorById(state, actorId) {
  const id = Number(actorId);
  if (!Number.isFinite(id)) return null;
  const actor = listWorldActors(state, { includeDead: true }).find((item) => item.id === id);
  return actor ?? null;
}

export function getActorsAtCity(state, cityId, opts = {}) {
  return listWorldActors(state, { ...opts, cityId });
}

export function countActorsByKind(state) {
  const actors = listWorldActors(state, { includeDead: true });
  const result = { heroesAlive: 0, heroesDead: 0, dynamicAlive: 0, dynamicDead: 0, totalAlive: 0 };
  for (const actor of actors) {
    result[`${actor.kind === 'hero' ? 'heroes' : 'dynamic'}${actor.alive ? 'Alive' : 'Dead'}`] += 1;
    if (actor.alive) result.totalAlive += 1;
  }
  return result;
}
