# Changelog

All notable changes to Cửu Châu Huyền Lục are documented here. This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses semantic versioning.

## [1.4.0] - 2027-01-01

### Added
- Estate hub sections for consumable formations (`Trận Bàn Tiêu Hao`) and spirit-beast reagent harvesting (`Thu Yêu Tài Linh Thú`, hidden when empty).
- Bazaar hub read-only section (`Tín Hiệu Cầu–Cung Thành Trấn`) surfacing profession demand and LOD city economy stock readouts.
- Command registry route `breed` (`breed:harvest:<beastId>`, `breed:demand`).

### Changed
- Called `tickCityEconomyDay` inside `engine.js` daily replay loop (preserving `30×1 === 1×30` and zero `rngState` mutation).
- Wired active formation `abodeDefensePct` bonuses directly into `applyAbodeThreat`.

## [1.3.0] - 2027-01-01

### Added
- Consumable deployable formation arrays (`formations.js`): four arrays (*Tụ Linh*, *Hộ Sơn*, *Trừ Tà*, *Phong Ma*) consuming talismans, cores, beast reagents, and Qi, awarding `formation_guild` XP, and routed via `formation:craft/deploy/status`.
- Spirit-beast breeder reagent loop and city demand signals (`profession-economy.js`): all 8 beast species harvest crafting reagents on a 7-day cooldown with `gatherer_guild` XP, paired with read-only city scarcity/demand readouts.
- World-First Phase 3–4 foundations: read-only unified `actors.js` facade over static heroes and dynamic NPCs, plus LOD-scoped deterministic `city-economy.js` stock snapshots (zero `rngState` mutation).

### Balanced
- Capped active formation bonuses (`expBonusPct <= 25`, `abodeDefensePct <= 30`, `heartDemonGuard <= 20`, `combatPower <= 12`).
- Required beast bond `>= 15`, capped harvests at `3/day`, and granted `2x` yield for Beast Dao or tier-3 beasts.

## [1.2.0] - 2027-01-01

### Added
- Inventory actions for dusty curios (`Khai mở` / `Đấu giá kín`) and rare+ items (`Tự giám định` / `Thuê giám định`) with zero secret leaks before reveal or appraisal.
- Read-only `getProfessionSynergySummary` connecting gatherer, alchemist, forger, formation, and appraisal loops.
- Vietnamese profession labels across craft-renown patronage rows and appraisal patron letters.

### Balanced
- Applied appraised value multiplier directly to `sellDirectToNpc` payouts (leaving unappraised items at `1x`).
- Aligned `gatherer_guild.matchPaths` to `['beast', 'alchemy', 'forging']` so direct material consumers receive matching guild XP.

### Fixed
- Added `excludeCityId` anti-repeat support for consecutive new campaigns in `createLocalApi.createSave` and `createCampaignState`.
- Reset reincarnated players to a different random starter village in `resetLifeState`.
- Removed static `Thanh Ngưu Thôn` pre-hydration placeholders from `public/index.html`.
- Cleared stale `seek_craft` goals for dead NPCs or invalid target cities.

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
