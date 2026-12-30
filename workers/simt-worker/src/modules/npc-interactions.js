/** Living NPC 2.0 barrel — split into cohesive modules under ./npc-interactions/. */
export {
  recordNpcMemory,
  pushWorldFeed,
  applyNpcRipple,
  npcMayReachPlayer,
  reconcileNpcOutreach
} from './npc-interactions/shared.js';
export {
  ensureInitialProposal,
  tickNpcInteractions
} from './npc-interactions/proposals.js';
export {
  startCityEncounter,
  checkProactiveCityEncounter,
  getCityNpcStalls,
  previewNpcInteractionCommand,
  executeNpcInteractionCommand,
  renderNpcProposalsSection,
  renderNpcStallSection,
  renderWorldFeedSection
} from './npc-interactions/encounters-and-stalls.js';
