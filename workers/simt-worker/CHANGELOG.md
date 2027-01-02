# Changelog

## [2.4.0] - 2027-01-02

### Added
- **Multi-Chapter Story Arcs (`story-arcs.js`)**: added 5 branching 5-chapter Xianxia story arcs (`sword_tomb`, `blood_moon_palace`, `alchemy_schism`, `thunder_sea_secret`, `heavenly_samsara`) surfaced in `world.chronicle`, with `righteous` (*Chính Đạo*), `demonic` (*Ma Đạo*), and `free` (*Tiêu Dao*) consequences modifying spirit stones, exp, karma, heart-demon tension, and granting an ancient Support Seal drop on completion.
- **Sect Spirit-Vein Wars (`sect-vein-war.js`)**: added capture/defense and daily harvest mechanics across all 13 world Ley Lines in `politics.court`, using authoritative `simulateTurnBattle` with allies (`vein_war:deploy:<veinId>`, `vein_war:collect`).
- **i18n (`en`/`zh`)**: added English and Chinese DTO phrase translations for v2.3–v2.4 features.

### Changed
- Unified static asset cache busting in `public/index.html` at `?v=96`.

## [2.3.0] - 2027-01-02

### Added
- **Build Presets (`build-presets.js`)**: 3 named loadout presets (`Săn Quái`, `Diệt Boss`, `Lôi Đài`) saving/loading skills, Support Seals, equipment, primary method, and tactical stance with owned-skill validation.
- **Vô Tận Thông Thiên Tháp (`endless-tower.js`)**: infinite floor challenge in `world.realms` with stacked `hash32` monster mods, Guardian (5F) / Sovereign (10F) bosses, `tower:wager` (+60% pending reward risk/reward), seal drops, and reincarnation-persisted `towerBestFloor`.
- **Tâm Ma Hóa Thân (`heart-demon.js`)**: Mirror Boss trial in `self.cultivation` copying the player's equipped skills, seals, and Dao Path; victory grants permanent **Đạo Tâm Kiên Cố** bonuses (`allResPct` & `bonusMasteryXp`) preserved across reincarnation.
- **Web Audio Combat SFX (`public/js/combat-sfx.js`)**: zero-asset Node-safe synthesizer triggered on clash beats and verdicts, gated by `settings.combatSfx`.

### Changed
- Unified static asset cache busting in `public/index.html` at `?v=95` and registered `./js/combat-sfx.js` in the importmap.

## [2.2.0] - 2027-01-02

### Added
- **Support Seal Picker Overlay (`screen-renderer.js`, `ui-cohesion.css`, `mobile.css`)**: replaced the blind `<select>` dropdown with a pure-DOM card-grid overlay featuring category filters, grade badges (`Nhất Phẩm`–`Ngũ Phẩm`), full effect descriptions, corruption tradeoff notes, and direct Equip/Unequip/Upgrade/Corrupt buttons.
- **Seal Progression, Drops & Corruption (`support-seals.js`)**: added `state.player.sealProgress` (`tier 1..5`, `copies`, `corrupted`), `grantSealDrop` on Rare/Ancient/Boss wins (Gates, Wilderness, Hard Bounties), `skill:seal:upgrade` (cash + artifactEssence, atomic check), and `skill:seal:corrupt` (deterministic 65% success via `hash32`, +30% potency / tradeoff).
- **Allies, Passives, Tactics, Pause & Wooden Dummy (`battle-sim.js`, `combat.js`, `app.js`)**: added companion/beast/puppet turn participation with **Song Tu Hợp Kích** every 3 turns, constitution/meridian passives (`thunder_body`, `immortal_body`, `sword_heart`, `water_meridian`, `flame_blood`), 4 tactical stances, `isHeartDemon` Mirror Boss mode, `staminaMitigationPct` reduction on defeat, mid-battle Pause/Resume toggle, and read-only **Mộc Nhân Thí Kiếm** 10-turn DPS preview (`runWoodenDummySim`).
- **i18n Coverage (`en`/`zh`)**: added English and Chinese DTO phrase translations for v2.0–v2.2 terminology.

### Fixed
- Fixed `hunts.js` checking `'blood_leech'` instead of `'regenerating_blood'`, and wired Spar settlement (`npc-interactions/sessions.js`) to emit a symmetrical `buildCombatClash` replay.
- Unified static asset cache busting in `public/index.html` at `?v=94`.

## [2.1.0] - 2027-01-02

### Added
- **Turn-by-Turn Symmetrical Battle Simulator (`battle-sim.js`)**: replaced the fixed 3-turn clash script with a deterministic, `hash32`-driven multi-turn simulation (1–20 turns) with **Sát Khí Bạo Phát** soft enrage from turn 13+ (+15% damage per turn on both sides), full `playerStatus`/`enemyStatus` buffs & debuffs (`burn`, `poison`, `shock`/stun at 3 stacks, `shred`, `void_mark`, `regen`, `sword_intent`), positive heal floaters, and automatic legacy verdict reconciliation.
- **12 PoE-Style Support Seals (`support-seals.js`)**: added 12 socketable seals (`multistrike`, `chain_aoe`, `concentrated`, `convert_fire`, `convert_thunder`, `convert_void`, `detonate_ailment`, `life_leech`, `fortify_shield`, `counter_strike`, `qi_surge`, `quick_cycle`) with mastery-gated socket slots (1 → 2 → 3 at ranks 1/3/5), `skill:seal:equip|unequip` commands, and pure-DOM `.skill-seal-bar` sockets in `self.arts`.
- **Realm-Gated 3 → 5 Skill Slots & 4/5-Skill Combos**: kept `MAX_EQUIPPED_SKILLS = 3` as the legacy base constant while `maxSkillSlotsForRealm(realmTier)` grants 3/4/5 slots for realm tiers 0/1/2+, paired with 3 new combos (`five_elements_grand_cycle`, `venom_flame_detonation`, `blood_immortal_aegis`).
- **Symmetrical Opponent Seals & Đạo Vực / Yêu Vực Domains**: Bosses, Rare/Ancient monsters, and Hero NPCs deterministically derive 0–3 matching Support Seals via `deriveOpponentSeals` (surfaced in `foeSight.opponentSealPreview` and clash verdict lines) and charge 3-turn Domains across 7 archetypes (`sword`, `body`, `alchemy`, `thunder`, `formation`, `demon`, `default`).

### Changed
- **Multi-Turn Clash UI**: moved `.clash-domain-banner` and `.clash-status-strip` cleanly around the 3-column `.clash-arena`, increased `CLASH_PLAYBACK_CAP_MS` from `12000` to `16000`, and enhanced `clashLogEntry` to display domain, stun, heal, shield, and triggered seal details.
- Unified static asset cache busting in `public/index.html` at `?v=93`.

## [2.0.0] - 2027-01-02

### Added
- **Wandering Legends, Homage Events & Easter Eggs (`wanderers-easter.js`)**: added 8 rotating wandering legends integrated into `social.heroes`, 7 multi-beat homage events integrated into `world.chronicle`, 10 deterministic Easter Eggs (including origin name recognition, Ancient slayer streak, haggle streak, and a 7-click `#btn-version-badge` Dao proverb secret), and the hidden PoE synergy `Huyết Viêm Hư Không`.
- **Monster Farming Overhaul (`farm-systems.js`)**: added Bestiary Mastery milestones (5/15/30 kills), Map Juicing tiers (`normal`/`provoke`/`blood_rite`), Celestial Mutation bonuses during *Huyết Nguyệt* / *Cửu Tinh Liên Châu*, Target-Farm item locking, Push Deeper chain multipliers (steps 4–5 with 50% loss penalty), Avatar Patrol cooldown runs, and deterministic monster mods on `hard` bounty hunts (`hunts.js`).
- **Expanded Catalog & Bespoke Art**: expanded catalog from **122 → 140 items** and **51 → 57 recipes** (7 new wearable gear pieces, 2 carried treasures, 3 consumables, 4 rare beast parts, 2 lure materials) plus 28 bespoke 128×128 sumi-e WebP icons registered in `scripts/sync-assets.mjs`.
- **Dao Than Combat & Equipped Skills Panel**: added read-only `combatProfile` (`self-hubs.js`) and `.dao-combat-panel` (`screen-renderer.js`) showing estimated effective damage, armor/DR, penetration, damage split, equipped skill slots, and actionable upgrade hints.

### Changed
- **Comprehensive Mobile UI Optimization**: fixed `.modal-body` flex squishing of `.beat-feed`, converted 3+1 KPI strips to balanced 2×2 grids on mobile, eliminated bottom CTA clipping with safe-area scroll padding, deduplicated mod/loot lines in `foeSight`, replaced generic `monster-mods.js` descriptions with exact numeric effects, and enabled single-row horizontal touch scrolling for tabs and filter chips across all 15 screens.
- Unified static asset cache busting in `public/index.html` at `?v=92`.

## [1.9.1] - 2027-01-02

### Added
- **PoE Combat & Build UI:** `playClashScene` (`public/js/app.js`) now renders `.clash-mod-strip` with 16px mod emblems (damage conversion, extra/void damage, armor/resistance penetration, monster rarity) and enriches combat verdict details; `self.cultivation` and `self.inventory` render `.poe-build-strip` powered by `combatAffixSummary` from `self-hubs.js`.
- **Touch & A11y Polish:** monster mod chips in `stroll-event-modals.js` are now toggleable buttons with inline `.monster-mod-detail` panels for mobile; added modal/drawer `Tab` focus trapping and focus restore; disabled session action buttons and toggled `aria-busy="true"` during active commands; added `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation to `self.arts` tabs; added `empty-reset-btn` clear-filter recovery and `(.section-fold-count)` badges.
- **P2 Loot Scaling Wiring:** `gates.js` and `wilderness.js` now pass `scrollChanceMult` (`bonusPermille`) into `rollRecipeScrollDrop` and roll deterministic `hash32` bonus Qi Essence from `rarityMult` without extra `rngState` draws.

### Changed
- **Full Z-Craft 100/100 Compliance:** cleared legacy CSS violations in `app.css`, `realm-gate-deck.css`, and `qi-meridian.css` (removed gradients, `text-shadow`, pill badge radius, idle `infinite` animation, and layout `width` transition) and removed remaining chrome emoji glyphs from `app.js` and `changelog-content.js`.
- Unified static asset cache busting in `public/index.html` at `?v=91`.

## [1.9.0] - 2027-01-02

### Added
- **PoE-Style Equipment Affixes** (crafting-affixes.js): added 15 Xianxia affixes for physical-to-element conversion (Metal, Wood, Water, Fire, Earth, and Lightning), gain-as-extra damage (Fire, Lightning, Water, and Void), armor/resistance penetration, loot scaling (Tụ Bảo IIQ and Cơ Duyên IIR), and combat sustain through life leech and Qi on kill. Conversion is normalized proportionally and all effects use strict caps.
- **Monster Mods and Rarity** (monster-mods.js): added four rarities (Common, Demonized, Rare, and Ancient Yao) and 14 deterministic combat, defense, and loot modifiers rolled with hash32 without mutating rngState. Mods are wired through mitigation.js, gates.js, and wilderness.js; higher mod counts visibly increase spirit-stone, extra-material, scroll, and Qi Essence drops.
- Added seven bespoke 128×128 sumi-e WebP mod emblems under public/assets/icons/mods/, rendered in foeSight badges and registered in scripts/sync-assets.mjs.
- Unified static asset cache busting in public/index.html at ?v=90.

All notable changes to Cửu Châu Huyền Lục are documented here. This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses semantic versioning.

## [1.8.1] - 2027-01-02

### Fixed
- **Unique Qi Circuit Acupoints:** `qi-circuit.js` now prevents an acupoint node from occupying more than one slot across all lanes in both `place` and `imprintQiLane`.
- **Craft Patronage State Guards:** `craft-renown.js` now requires `pending` for `accept`/`decline`, `active` for `deliver`/`deliver_flawed`, and `pending` or `active` for `abandon`/`compensate`/`haggle`. Each request can be haggled once, and `deliver` verifies owned bag quantity before granting rewards.
- **Static Asset Cache Busting:** unified asset references in `public/index.html` at `?v=89`.
## [1.8.0] - 2027-01-02

### Changed
- **Focused Realm View:** `world.realms` now opens directly on active rift gates (`gate`) or accessible realms (`open`), avoiding a list led by locked realms.
- **Cultivation Grimoire:** `self.arts` now groups cultivation into three tabs—Ultimate Arts & Manuals, Heavenly Cycle Qi Diagram, and Passives & Appraisal—with every panel accessible and a focused visual rhythm.
- **Dense Screen Navigation:** collapsible secondary `.section-fold` sections show row-count badges on screens with four or more visible sections, reducing vertical scrolling.
- **Accessible RPG Tabs:** added `role="tablist"`, `role="tab"`, `aria-selected`, and deduplicated `.filter-chip-count` badges; unified token-clean `public/styles/ui-cohesion.css` at `?v=88`.

## [1.7.0] - 2027-01-02

### Added
- **Overseas World Expansion:** expanded the world to **164 settlements**, **64 mystic realms**, and **11 continents**, with 44 cartography landmarks, scaled dynamic NPC populations, and overseas travellers.
- **Wave 1–3 Gameplay Expansion:** added interactive dynamic NPCs, overseas quest chains, 8 wild lairs, and stroll lore; maritime Linh Chu upgrades, sea-voyage events, and cross-continent trade contracts; overseas sect branches, continental tournaments, regional events, and an ascension endgame.
- **UI & Localization:** delivered full `vi`/`en`/`zh` i18n with a start-screen language switcher; Torn-style Hero HUD and Bazaar Shelf with shared `ui-kit`; PoE-style Qi Circuit tree with an undo stack; `@kzxl/zerojs` v0.8.0 integration; 16 bespoke ink-wash mystic-realm and rift-gate artworks; and unified passive/life skills in `self.arts` with direct appraisal learning paths.

### Fixed
- Restored day-replay determinism (`30×1 === 1×30`) across commissions, rift gates, NPC interactions, and `rngState`.
- Converted `maritime-trade` and `sect-expansion` `previewCommand` handlers to throw-free descriptions while preserving execution guards; guarded null state in `passive-skills-overview`.
- Updated stale world counts from `132`/`51` to `164`/`64` across HTML and all three locales.
- Added seven missing JavaScript modules and modals to the `index.html` import map, unified at `?v=87`, and added DOM null guards in `app.js`.

## [1.6.0] - 2027-01-02

### Added
- **Wave C Game-UI Decks** (`game-ui-decks.js`, `game-ui-decks.css`): sumi-e **Bounty Board** (`BountyBoard`) for `military.arena`, **Collection Album** (`CollectionAlbum`) for wonders and collected relics in `world.chronicle`, and **Quest Scroll** (`QuestScroll`) for starter steps, karma seeds, and ambitions in `self.journal`. Uses semantic tokens only, zero raw hex, zero `999px` radii, compositor-only transitions, `:focus-visible`, `prefers-reduced-motion`, and `>= 44px` tap targets.
- Recursive zero-`innerHTML` regression suite (`tests/no-inner-html.test.mjs`) scanning every `.js` file under `public/js/`.

### Changed
- Removed all remaining `innerHTML` sinks across `app.js` (declarative `DOCK_ICONS` rendered via `document.createElementNS`), `screen-renderer.js`, `city-inspector.js`, `map-inspectors.js`, `modals/breakthrough-modal.js` (SVG fallback and header nodes built with DOM APIs), `modals/place-npc-modals.js`, and `modals/utility-modals.js`.
- Unified asset cache-bust version in `public/index.html` to `?v=77` and linked `game-ui-decks.js` and `game-ui-decks.css`.

## [1.5.2] - 2027-01-02

### Added
- Wired **Dao Companion 3.0** passive effects directly into gameplay formulas: `companionBonus` in `computeCombatBreakdown` and `BREAKDOWN_PARTS_VI`, seclusion EXP & heart-demon relief in `world/cultivation.js`, `companionShieldMod` in `evaluateBreakthrough`, `companionAbodeDefensePct` in `applyAbodeThreat`, and linear daily `bondXp` / `affinity` accrual for residing companions in `tickExpansionDays`.
- Added deterministic `bondXp` (and `dualCount` on dual cultivation) gains inside `executeCompanionCommand` (`dual_cultivate` +30, `give_elixir` +15, `send_token` +25, `remote_letter` +5 after the daily limit check).
- Wave B3 UI (`parchment-dossier.js`, `parchment-dossier.css`): sumi-e **Omen Dossier** (`OmenScroll`), **Spy Seal Grid** (`SpySealGrid`), and **Sealed Letters** (`SealedLetters`) mounted in `screen-renderer.js` for `society.espionage` and `social.letters` while preserving existing section headings, columns, and `isHiddenWhenEmpty` contracts.

### Changed
- Unified asset cache-bust version in `public/index.html` to `?v=76` and linked `parchment-dossier.js` and `parchment-dossier.css`.

## [1.5.1] - 2027-01-01

### Added
- Shared presence, location, and active-session guards (`src/core/presence-guards.js`) enforcing same-city checks for breakthrough escorts (`helpNpcBreakthrough`), fighting grand calamities (`supportGrandCalamity('fight')`), and local proposals (`gate_coop`, `rescue_sos`, `spar_challenge`).
- **Dao Companion 3.0** (`src/modules/companion/sanctuary.js`): 4 bond stages (`first_vow`, `kindred_spirit`, `life_and_death`, `one_heart`), shared abode residence (`toggleCompanionAbode` / `companion:toggle_abode`, `computeCompanionAbodeAura`), capped combat/breakthrough/exp assist bonuses (`computeCompanionAssistBonuses`), keepsake & former-bond gallery (`buildCompanionKeepsakeGallery`), and enriched Sanctuary DTO (`buildCompanionSanctuaryDto`).
- Sumi-e **Companion Sanctuary** card (`companion-sanctuary-card.js`, `companion-sanctuary.css`) mounted inside `lineage.family` with `transform`-only progress meter, `var(--font-display)` headings, zero raw hex colors, zero `innerHTML`, and `>= 44px` mobile tap targets.

### Fixed
- Split remote vs in-person actions across `social.heroes` and `social.letters` with `"Cần tới <thành>"` hints and `focusCityId` navigation while preserving remote chat, gifts, funds, favors, appeasement, letter claims, trade offers, and declines.
- Normalized `lineage.bonds` array vs legacy keyed-object handling across `companion/actions.js` and `companion/core.js`.
- Fixed duplicate city-name error wording in `supportGrandCalamity` and unified asset cache-bust version to `?v=75`.

## [1.5.0] - 2027-01-01

### Added
- Interactive SVG meridian graph for **Chu Thiên Khí Đồ** (`qi-meridian-graph.js`, `qi-meridian.css`): Nhâm/Đốc/Xung conduits, Dantian element radiogroup, tabbed acupoint picker with live delta previews, `converge_one` focus lane selector, and one-shot `.is-fresh` ignition animations.
- Physical **Recipe Scroll** bag items (`recipe-scroll-catalog.js`, `recipe-scrolls.js`, IDs `1001–1051`, weight `0`, always carried across travel/teleport, excluded from ordinary markets). T0 basics are purchasable at Bách Nghệ; T1–T4 scrolls drop exclusively from hunting, wilderness lairs, rift gate bosses, mystic realms, stroll encounters, and curio 118.
- **Wilderness Camp** (`src/modules/world/camp.js`, `camp:rest`): outdoor resting recovers bounded HP (`+25%`), fatigue (`-20`), stress (`-12`), and qi (`+8`) over 1 day with deterministic ambush chance reduced by retainers, beasts, wards, and `ambush_guard` affixes (never drops HP below `1`).
- **Xianxia Prefix / Suffix Affix System (T1–T5)** (`src/modules/crafting-affixes.js`): independent prefix (`Thiên Văn`) / suffix (`Địa Văn`) budgets by artifact grade, exclusive stat groups, slot legality, lock/reforge-side/upgrade/purge helpers, and survival suffixes (`fatigue_relief`, `ambush_guard`, `recovery_bonus`).
- Game-UI upgrades: **Realm Gate Deck** (`realm-gate-deck.js`), **Abode Diorama** (`abode-diorama.js`: `SpiritFieldPlots`, `VeinGauge`, `FormationDiscs`), and SVG station emblems + reagent pips + source hint chips on Bách Nghệ (`craft-station-glyphs.js`, `crafts-rpg-panel.js`).

### Changed
- Removed free `#btn-rest` (**Tĩnh tọa**) button, `R` hotkey, and `restDay()` UI calls from the quickbar (legacy API marked deprecated for test compatibility).
- Boosted fatigue relief on teas, rations, and `clear_mind_pill` in `economy-data.js`.
- Added `Đồ phổ` filter chip and scroll inspection rows in `Hành Trang`; added scroll count metric and removed decorative `⚠` chrome glyph in `Bách Nghệ`; filtered non-catalog scroll IDs from `founded-sect.js` contribute rows.
- Unified asset cache-bust version to `?v=74`.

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
