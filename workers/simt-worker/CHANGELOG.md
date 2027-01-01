# Changelog

All notable changes to Cửu Châu Huyền Lục are documented here. This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses semantic versioning.

## [1.1.0] - 2027-01-01

### Added
- Breakthrough ritual with transparent odds, up to two auxiliary pills, weak-pill lockout and waste warnings, permanent lifespan sacrifice, prayer selection, and an ink-wash tribulation background.
- Autonomous NPC courtship with configurable gender preference, eligibility checks, gift offering at 35 affinity, and confession at 60 affinity.
- Eight anonymous Dust-Covered Oddities (IDs 115–122) with sumi-e item icons and Hanzi catalog names, identifiable through appraisal or spiritual-energy cleansing and auctionable in their original state.
- Interlocking Appraiser profession (`item-appraisal.js`): selective hidden traits on rare+ items and curios (self-appraisal or NPC appraiser fee through ledger), unified appraisal progress across people/relics/curios/items, and `appraisal` as the 5th craft renown discipline so NPCs seek out renowned appraisers.
- Twelve clue-linked quest chains, two tier-five realms (Eternal Night Imperial Abyss and Feathered Serpent Heavenly Ruins), tier-four and tier-five cave abodes, an intercontinental tournament rotation, and five crafting/alchemy/appraisal reputation ranks with VIP auctions at 70 reputation.

### Changed
- World-event clocks use day-based cadence for auctions, tournaments, and spatial rifts.

### Balanced
- Capped cumulative seclusion speed at +250% (3.5x) and added cultivation-rhythm warnings.
- Scaled rift and hunt difficulty with town danger while protecting tier E/D beginners.
- Capped cave-abode defense mitigation at +30% from living guests on guard.

### Fixed
- Enforced autonomous-world invariants: dead NPCs do not clear rifts or contribute defense; expired clues refresh twice before archival as `stalled_archived`; corrected first NPC crafting-order cooldown; and routed transactions through the actual spirit-stone ledger.
- Made `getActiveMapClues` read-only.

## [1.0.0] - 2026-12-31

### Added
- Dao Companion 2.0 with three cards, illustrated heartfelt letters, and lifespan pills.
- Travel and Exploration 2.0, four-tier dynamic sect populations, and life-stage progression from birth through aging, illness, and death.
- NPC divine weapons and ancient-tomb relics: NPC crafting and alchemy entries in the shared Divine Armament Register, consignment auctions, tribulation deaths, and the Fallen Hall.

## [0.5.0] - 2026-11-10

### Added
- Personal sects, the imperial court, day-based time balancing, and local economies.
- Vietnamese, English, and Chinese localization and browser Local-First mode.
