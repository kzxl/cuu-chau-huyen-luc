/** Public barrel for world travel, atlas/map scene, cultivation breakthroughs, mystic realms, and strolls. */
export { cooldownDays, realmTierName, gainExperiencePoints, revealAroundCity, readWonderDay } from './world/shared.js';
export { evaluateBreakthrough, executeWorldCommand } from './world/cultivation.js';
export { getStaticWorldAtlas, buildMapScene } from './world/map-scene.js';
export { triggerStroll, resolveStrollChoice } from './world/stroll.js';
