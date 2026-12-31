/**
 * Thin facade for the social and court domain. Implementation lives in `../social/`:
 * - npc-directory.js: shared social helpers, NPC directory, relationship network screens.
 * - founded-sect.js: player-founded personal sect (founding, seat, disciples, upgrades).
 * - npc-favor.js: NPC favors, bonds, hero interactions, gifts.
 * - sect-office.js: sect office, ranks, court service and duties.
 * Keep this file re-export only so existing importers stay unchanged.
 */
export { renderNpcDirectoryScreen, renderSocialNetworkScreen } from '../social/npc-directory.js';
export {
  contributeToSect,
  enlistDisciple,
  foundSect,
  foundedSectChoices,
  sectUpkeepCost,
  sendDiscipleHunting,
  sendDiscipleToGate,
  teachDisciple,
  tickSectDisciples,
  tickSectDuties,
  tickSectUpkeep,
  upgradeSect,
  withdrawFromSect,
} from '../social/founded-sect.js';
export {
  callNpcFavor,
  chatWith,
  favorOf,
  giftHero,
  grantNpcFavor,
  learnSkill,
  recruitHero,
} from '../social/npc-favor.js';
export { alignSect, promoteOffice, renderCourtScreen, serveSect } from '../social/sect-office.js';
