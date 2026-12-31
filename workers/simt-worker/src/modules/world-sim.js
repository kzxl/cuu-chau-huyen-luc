/** Public barrel for living world simulation, NPC state, calamities, travellers, and espionage screen. */
export { recordKarmaAction } from './world-sim/shared.js';
export { ensureNpcStates, getNpcDynamicState, adjustNpcGrudge, helpNpcBreakthrough } from './world-sim/npcs.js';
export { supportGrandCalamity, getCityOwnerFaction, getActiveRouteHazard, buildMapTravellers, tickLivingWorld } from './world-sim/politics.js';
export { renderEspionageScreen, renderRivalGuildSection, executeEspionageCommand, previewEspionageCommand } from './world-sim/espionage-screen.js';
