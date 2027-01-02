# Cửu Châu Huyền Lục · SimT

[![Tests](https://img.shields.io/badge/Tests-1135%2F1135%20Passed-emerald.svg)](workers/simt-worker/tests/)
[![Version](https://img.shields.io/badge/Version-v1.6.0-crimson.svg)](workers/simt-worker/CHANGELOG.md)
[![Runtime](https://img.shields.io/badge/Runtime-Local--First%20ES2022-blueviolet.svg)](workers/simt-worker/)
[![Play](https://img.shields.io/badge/Play-GitHub%20Pages-blue.svg)](https://kzxl.github.io/cuu-chau-huyen-luc/)
[![License](https://img.shields.io/badge/License-MIT-gray.svg)](LICENSE)

**Cửu Châu Huyền Lục** is a local-first cultivation, commerce, and living-world sandbox built with pure ES2022 JavaScript. The browser is the default runtime. The public game is at [kzxl.github.io/cuu-chau-huyen-luc](https://kzxl.github.io/cuu-chau-huyen-luc/). An optional Cloudflare Worker backend is available with `?mode=server`. The active implementation is under [`workers/simt-worker/`](workers/simt-worker/); the C# desktop implementation is a frozen archive.

## Screenshots

| World Map & 4-Corner HUD | Chu Thiên Khí Đồ (SVG Meridian Graph) | Realm Gate Deck (`world.realms`) |
| :---: | :---: | :---: |
| ![World Map and 4-Corner HUD](docs/screenshots/09_world_map_hud.png) | ![Chu Thiên Khí Đồ SVG Meridian Graph](docs/screenshots/10_qi_circuit_panel.png) | ![Realm Gate Deck](docs/screenshots/14_realm_gate_deck.png) |

| Bách Nghệ RPG Workshop (Desktop) | Equipped Weapon Card (Mobile) | Bách Nghệ RPG Workshop (Mobile) |
| :---: | :---: | :---: |
| ![Bách Nghệ RPG Workshop](docs/screenshots/11_crafts_rpg_workshop.png) | ![Equipped Weapon Chronicle Card](docs/screenshots/12_equipped_weapon_card.png) | ![Bách Nghệ RPG Workshop Mobile](docs/screenshots/13_crafts_rpg_mobile.png) |

## Features

| Area | Capabilities |
| --- | --- |
| **World and procedural map** | 132 settlements across 11 continents, including 6 starter villages; 12 factions; 51 mystic realms; 13 ley lines; 28 wonders; and 6 celestial phenomena. The HiDPI Canvas 2D ink-wash map includes a 4-corner map-first HUD, Fog of War, organic fractal coastlines, borderless ink typography, tile-cached terrain, and a local Web Audio meditative soundscape (`public/js/ambience-audio.js`). |
| **Chu Thiên Khí Đồ (Meridian Circuit)** | Order-sensitive three-lane meridian routing (**Nhâm Mạch**, **Đốc Mạch**, **Xung Mạch**) linked directly to equipped combat skill slots (`modules/qi-circuit.js`, `public/js/qi-circuit-panel.js`). Features `Đan Điền` origin selection, **Tiểu Chu Thiên** & **Đại Chu Thiên** (spirit-vein abode / origin ley line) cycles, **Tý Ngọ Lưu Chú** solar-term & celestial resonance, **Kỳ Huyệt** keystones (`Vạn Lưu Quy Nhất`, `Nghịch Chuyển Chu Thiên`), deterministic **Dị Hỏa Thối Mạch** slot tempering (`0..2`), scar healing via **Song Tu Giao Mạch**, and **Mạch Văn Tiền Kiếp** (`boon_meridian_imprint`) reincarnation carryover (non-imprinted lanes reset cleanly on rebirth). |
| **Đồng Hành Chi Binh & Weapon Chronicle** | Upgrade any ordinary equipped weapon alongside legendary pieces into a lifelong companion blade (`modules/weapon-chronicle.js`, `public/js/weapon-chronicle-card.js`). Includes **Grade 5 Tiên Khí** ascension, **Dung luyện** (`devourChoices` → `Khí Uẩn`), **Lôi Văn** tribulation scar tempering, **Bản Mệnh** bonding, **Khắc Khí Văn**, dedicated `upgradeLog` history (separate from combat `HISTORY_CAP`), **Heirloom Weapon** reincarnation (`boon_heirloom_weapon`), clickable `○ Trống` socket buttons, and a 2-column mobile-ready action grid with `is-compact` provenance header deduplication. |
| **Bách Nghệ RPG Workshop** | Sumi-e RPG crafting dashboard (`public/js/crafts-rpg-panel.js`, `public/js/craft-station-glyphs.js`) with rounded integer **Danh Nghệ** score, 3-up KPI strip, collapsible discipline guide, station SVG emblems (cauldron, anvil, talisman brush, wok), reagent pips (`have/need`), `Nơi tìm` scroll source hint chips, station upgrade cards (`Huyền Thiết Dung Lô`, `Thanh Trúc Chu Sa Đài`), and **Realm Gate Deck** (`realm-gate-deck.js`) / **Abode Diorama** (`abode-diorama.js`) game-first UI upgrades. |
| **Physical Recipe Scrolls & Survival Camp (`v1.5.0`)** | 51 physical recipe scroll bag items (`recipe-scroll-catalog.js`, `recipe-scrolls.js`, IDs `1001–1051`, weight `0`, always carried on travel/teleport, isolated from ordinary markets). T0 basics are sold at Bách Nghệ; T1–T4 scrolls drop exclusively from hunts, wilderness lairs, rift gate bosses, mystic realms, stroll finds, and curio 118. Studying consumes 1 scroll. Free `#btn-rest` (**Tĩnh tọa**) has been removed from the quickbar in favor of fatigue-relief pills/teas and **Wilderness Camp** (`camp:rest`: bounded recovery with deterministic ambush risk reduced by retainers, beasts, wards, and `ambush_guard` affixes). |
| **Xianxia Prefix / Suffix Affixes (`v1.5.0`)** | Separate **Prefix (`Thiên Văn`)** and **Suffix (`Địa Văn`)** budgets by artifact grade (`crafting-affixes.js`, T1–T5), exclusive stat groups, slot restrictions, lock/reforge-side/upgrade/purge helpers, and survival suffixes (`fatigue_relief`, `ambush_guard`, `recovery_bonus`) wired directly into camping. |
| **Presence Guards & Dao Companion 3.0 (`v1.5.1`–`v1.5.2`)** | Shared location/session guards (`presence-guards.js`) split remote actions from in-person actions with `"Cần tới <thành>"` hints and `focusCityId`. **Dao Companion 3.0** (`companion/sanctuary.js`, `companion-sanctuary-card.js`) adds 4 Bond Stages (`Sơ Kết` → `Tri Kỷ` → `Sinh Tử` → `Đồng Tâm`), shared Abode residence aura (`companion:toggle_abode`), capped combat/breakthrough/exp/heart-demon passive bonuses wired directly into `combat.js`, `cultivation.js`, `abode-events.js`, and linear daily `bondXp`/affinity ticks, plus a Keepsake Gallery and sumi-e Sanctuary card. |
| **Omen Dossier & Sealed Letters UI (`v1.5.2`)** | Sumi-e parchment scroll cards (`OmenScroll`), spy talisman seal grid (`SpySealGrid`), and wax-sealed letter envelopes (`SealedLetters`) (`parchment-dossier.js`, `parchment-dossier.css`) mounted in `society.espionage` and `social.letters` with zero `innerHTML`, semantic tokens, and `>=44px` mobile targets. |
| **Wave C Game-UI Decks & Zero-`innerHTML` (`v1.6.0`)** | Sumi-e **Bounty Board** (`BountyBoard`), **Collection Album** (`CollectionAlbum`), and **Quest Scroll** (`QuestScroll`) (`game-ui-decks.js`, `game-ui-decks.css`) mounted in `military.arena`, `world.chronicle`, and `self.journal`; eliminated every remaining `innerHTML` sink across `public/js/` (declarative `createElementNS` SVG icons and banner fallback), enforced by `no-inner-html.test.mjs`. |
| **Cultivation, economy, and careers** | 8 Dao paths, 4 guilds, **122 items + 51 recipe scrolls**, 51 recipes, and 6 seeds. Features include multi-slot cultivation methods (`cultivation-methods.js`), skill practice and mastery that stop at bottlenecks until a breakthrough succeeds (`skills/mastery.js`), scaling armor and elemental resistance mitigation (`skills/mitigation.js`), standardized crafting disciplines (`crafting/*`), weapon provenance/LOT codes, Master's Seal, Weapon Legends & custom inscription (`gear-provenance.js`, `gear-memory.js`), renown-driven NPC crafting patronage with escrow protection (`craft-renown.js`), alchemy furnace and workshop evolution (`alchemy-furnace.js`, `crafting-workshop.js`, `workshop-evolution.js`), Heavenly Flames and mini-tribulations (`flame-tribulation.js`), Spirit Beasts, use-based Resistances and Dao Titles (`spirit-beasts.js`, `resistances-titles.js`), tactics/avatar/queue (`tactics-avatar-queue.js`), Reincarnation / *Phù Sinh Lục* (`reincarnation.js`, 10 boons), Intel Auction (`intel-auction.js`), Leisure activities (`leisure.js`), Wild Harvest Marks (`wild-harvest-marks.js`), and unified core helpers (`core/elements.js`, `core/rank-ladder.js`, `core/player-stats.js`, `woundMitigationPctOf`). |
| **Time, lifespan, and anti-spam balance** | Unified day-based action economy (`core/time-balance.js`: 360 days/year, realm lifespan `[80, 150, 300, 650, 1400, 3000]`, O(1) seclusion up to 10 years, breakthrough ETA and exhaustion penalties under 20%/10% remaining lifespan), explicit `player.hp`/`maxHp` decoupled from legacy `stamina` with automatic migration, and daily diminishing-return caps for skill/alchemy mastery and NPC affinity (`core/anti-spam.js`). |
| **Dao Companion 2.0 & living NPC life logs** | Up to 3 bonded companions (1 primary + 2 secondary with jealousy/fee scaling), seeded NPC age/lifespan with companion mortality & keepsakes, 3 grades of Longevity Elixir (`Thọ Nguyên Đan`), pure deterministic illustrated `Lời nhắn của đạo lữ` letters (5 gongbi 1600×800 WebP banners), `Bình Sinh Ký` life chronicle for every NPC, Option B autonomous NPC cultivation pacing, personal NPC opportunities (`rollNpcOpportunity`), and next-generation dynamic NPC population with 4-tier rosters across all 12 factions (`world-sim/npc-population.js`). |
| **Multi-language UI (i18n)** | Zero-dependency `vi` / `en` / `zh` localization (`core/i18n.js`, `locales/*`) with live switching from the Settings modal. |
| **Cities, court, and a personal sect** | Every city has a board, market counters with haggling, an inn, a clinic, a shop, jobs, bounties, companions, and sparring (`city-board.js`, `haggling.js`, `city-places.js`, `town-jobs.js`, `hunts.js`, `party.js`, `sparring.js`). At Kim Đan, 450 fame, and 2,000 linh thạch, the player can found a named sect at a chosen city (`social/founded-sect.js`, `character/social-court.js`). |
| **Dynamic Rift Gates (`E`–`S`)** | World-spawning gates with countdown timers, Red Gate retreat locks, Double Dungeon ancient altars, Dungeon Break market shocks, and autonomous NPC clearing (`gates.js`). |
| **Living NPC 2.0 and multi-beat event chronicle** | 20 heroes with personal names and older epithets, 5 personas, ally/rival ripple effects, memory tags, two-way proposals, proactive encounters, and roaming stalls (`npc-interactions.js`, `npc-names.js`); deterministic quick Đàm đạo dialogue (`npc-dialogue.js`); and structured multi-beat `beats[]` timelines (`event-beats.js`). Published portraits, busts, skill pictures, and creature pictures ship with the game. |
| **Local-first storage** | IndexedDB saves and metadata by default, bounded browser-storage fallbacks, portable save files, and an optional Cloudflare Worker backend. See the [worker documentation](workers/simt-worker/README.md) for schemas, migration, file format, and KV operation details. |
| **In-app legal and open-source notice** | Terms of Use, Privacy Policy, and Open-Source License credits modal (`public/js/legal-content.js`). |

## Quick start

Requires Node.js 20 or later.

```bash
git clone https://github.com/kzxl/cuu-chau-huyen-luc.git
cd cuu-chau-huyen-luc/workers/simt-worker
npm run sync-assets
npm test
npm run dev
```

Open `http://127.0.0.1:5185/` for local browser storage or `http://127.0.0.1:5185/?mode=server` for Worker API mode.

## Verification

- `npm test`: **1,135/1,135** automated tests covering the worker, world catalogs, gameplay systems, Wave C Game-UI Decks & zero-`innerHTML` compliance, presence/location guards, Dao Companion 3.0 & passive wiring, Omen Dossier & Sealed Letters UI, Chu Thiên Khí Đồ SVG graph, physical recipe scrolls, wilderness camp, Xianxia prefix/suffix affixes, Realm Gate Deck, Abode Diorama, Đồng Hành Chi Binh, Bách Nghệ RPG UI, browser storage, and save compatibility.
- `npm run sync-assets`: verifies standalone assets and mirrors engine modules into `public/engine/` without deleting files.

## Repository structure

```text
cuu-chau-huyen-luc/
├── workers/simt-worker/          # Active ES2022 game and Cloudflare Worker package
│   ├── src/core/                 # Deterministic state, world catalogs, save codec, and summaries
│   ├── src/modules/              # Cultivation, economy, gates, NPCs, and event systems
│   ├── src/storage.js            # Optional Cloudflare KV save backend
│   ├── src/worker.js             # Worker fetch entry point
│   ├── public/js/                # Browser application, IndexedDB, audio, legal content, and local saves
│   ├── public/engine/            # Browser mirrors of `src/`, including save-codec.js and save-summary.js
│   ├── scripts/sync-assets.mjs   # Asset verifier and browser-engine mirror
│   └── tests/                    # Node test suite
├── src/                          # Frozen legacy C# desktop archive
├── tests/                        # Frozen legacy C# tests
└── SimT.sln                      # Frozen legacy .NET solution
```

## Deployment

GitHub Pages serves the local-first game at [https://kzxl.github.io/cuu-chau-huyen-luc/](https://kzxl.github.io/cuu-chau-huyen-luc/). The workflow in `.github/workflows/pages.yml` publishes `workers/simt-worker/public` from `main` and leaves draft portrait folders out of the upload. Asset URLs are relative to that folder, so the same files work at the project URL. Open the Pages URL without `?mode=server`. Server mode still needs the Cloudflare Worker.

```bash
cd workers/simt-worker
npx wrangler login
npm run deploy
```

For persistent server-mode saves, create a KV namespace and configure the `[[kv_namespaces]]` block in `workers/simt-worker/wrangler.toml`.

## License

MIT License. See [`LICENSE`](LICENSE).
