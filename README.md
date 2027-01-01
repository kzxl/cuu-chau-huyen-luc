# Cửu Châu Huyền Lục · SimT

[![Tests](https://img.shields.io/badge/Tests-809%2F809%20Passed-emerald.svg)](workers/simt-worker/tests/)
[![Runtime](https://img.shields.io/badge/Runtime-Local--First%20ES2022-blueviolet.svg)](workers/simt-worker/)
[![Play](https://img.shields.io/badge/Play-GitHub%20Pages-blue.svg)](https://kzxl.github.io/cuu-chau-huyen-luc/)
[![License](https://img.shields.io/badge/License-MIT-gray.svg)](LICENSE)

**Cửu Châu Huyền Lục** is a local-first cultivation, commerce, and living-world sandbox built with pure ES2022 JavaScript. The browser is the default runtime. The public game is at [kzxl.github.io/cuu-chau-huyen-luc](https://kzxl.github.io/cuu-chau-huyen-luc/). An optional Cloudflare Worker backend is available with `?mode=server`. The active implementation is under [`workers/simt-worker/`](workers/simt-worker/); the C# desktop implementation is a frozen archive.

## Features

| Area | Capabilities |
| --- | --- |
| **World and procedural map** | 132 settlements across 11 continents, including 6 starter villages; 12 factions; 51 mystic realms; 13 ley lines; 28 wonders; and 6 celestial phenomena. The HiDPI Canvas 2D ink-wash map includes a 4-corner map-first HUD, Fog of War, organic fractal coastlines, borderless ink typography, tile-cached terrain, and a local Web Audio meditative soundscape (`public/js/ambience-audio.js`). |
| **Cultivation, economy, and careers** | 8 Dao paths, 4 guilds, 114 items, 51 recipes, and 6 seeds. Features include multi-slot cultivation methods (`cultivation-methods.js`), skill practice and mastery that stop at bottlenecks until a breakthrough succeeds (`skills/mastery.js`), scaling armor and elemental resistance mitigation (`skills/mitigation.js`), standardized crafting disciplines (`crafting/*`), weapon provenance/LOT codes, Master's Seal, Weapon Legends & custom inscription (`gear-provenance.js`, `gear-memory.js`), renown-driven NPC crafting patronage with escrow protection (`craft-renown.js`), alchemy furnace and workshop evolution (`alchemy-furnace.js`, `crafting-workshop.js`, `workshop-evolution.js`), Heavenly Flames and mini-tribulations (`flame-tribulation.js`), Spirit Beasts, use-based Resistances and Dao Titles (`spirit-beasts.js`, `resistances-titles.js`), tactics/avatar/queue (`tactics-avatar-queue.js`), Reincarnation / *Phù Sinh Lục* (`reincarnation.js`), Intel Auction (`intel-auction.js`), Leisure activities (`leisure.js`), and Wild Harvest Marks (`wild-harvest-marks.js`). |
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

- `npm test`: 720 automated tests covering the worker, world catalogs, gameplay systems, browser storage, and save compatibility.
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
