import { CITIES } from '../../core/world-data.js';

const CITY_IDS = new Set(CITIES.map((city) => Number(city.id)));
const clamp = (value) => Math.max(40, Math.min(160, Math.trunc(Number(value) || 100)));
const dayOf = (state) => Math.trunc(Number(state?.clock?.dayIndex ?? state?.worldSim?.lastSimDay ?? 0)) || 0;

export function ensureCityEconomyState(state) {
  if (!state.worldSim || typeof state.worldSim !== 'object') state.worldSim = {};
  let economy = state.worldSim.cityEconomy;
  if (!economy || typeof economy !== 'object' || Array.isArray(economy)) {
    economy = { cities: {}, lastGlobalTickDay: null };
    state.worldSim.cityEconomy = economy;
  }
  if (!economy.cities || typeof economy.cities !== 'object' || Array.isArray(economy.cities)) economy.cities = {};
  if (!Object.hasOwn(economy, 'lastGlobalTickDay')) economy.lastGlobalTickDay = null;
  return economy;
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function scarcity(supply, demand) {
  const delta = demand - supply;
  return delta > 8 ? 'scarce' : delta < -8 ? 'surplus' : 'balanced';
}

export function tickCityEconomyDay(state, { activeCityIds = null } = {}) {
  const economy = ensureCityEconomyState(state);
  const day = dayOf(state);
  const ids = new Set();
  if (activeCityIds != null) {
    for (const id of activeCityIds) if (CITY_IDS.has(Number(id)) && ids.size < 24) ids.add(Number(id));
  } else {
    const add = (id) => { if (CITY_IDS.has(Number(id)) && ids.size < 24) ids.add(Number(id)); };
    add(state.player?.currentCityId);
    add(state.sect?.founded?.cityId ?? state.player?.foundedSect?.cityId ?? state.foundedSect?.cityId);
    for (const request of state.player?.craftRenown?.requests ?? []) if (['pending', 'active'].includes(request?.status)) add(request.cityId);
    for (const gate of state.worldSim?.gates ?? []) if (['active', 'open', 'enroute'].includes(gate?.status)) add(gate.cityId ?? gate.targetCityId);
  }
  for (const cityId of [...ids].sort((a, b) => a - b)) {
    const prior = economy.cities[String(cityId)] ?? { supplyIndex: 100, demandIndex: 100 };
    if (prior.lastTickDay === day) continue;
    const seed = `${day}:${cityId}`;
    const supplyIndex = clamp(clamp(prior.supplyIndex) + (hash(`${seed}:s`) % 7) - 3);
    const demandIndex = clamp(clamp(prior.demandIndex) + (hash(`${seed}:d`) % 7) - 3);
    economy.cities[String(cityId)] = { supplyIndex, demandIndex, scarcityTag: scarcity(supplyIndex, demandIndex), lastTickDay: day };
  }
  economy.lastGlobalTickDay = day;
  return economy;
}

export function getCityEconomyView(state, cityId) {
  const id = Number(cityId);
  const record = state?.worldSim?.cityEconomy?.cities?.[String(id)];
  if (!record) return { cityId: id, supplyIndex: 100, demandIndex: 100, scarcityTag: 'balanced', priceHintPct: 0, lastTickDay: null, tracked: false };
  const supplyIndex = clamp(record.supplyIndex);
  const demandIndex = clamp(record.demandIndex);
  return {
    cityId: id,
    supplyIndex,
    demandIndex,
    scarcityTag: scarcity(supplyIndex, demandIndex),
    priceHintPct: Math.max(-20, Math.min(25, Math.round((demandIndex - supplyIndex) / 2))),
    lastTickDay: record.lastTickDay ?? null,
    tracked: true,
  };
}
