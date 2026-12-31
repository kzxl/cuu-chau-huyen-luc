# Cửu Châu Huyền Lục · SimT

[![Tests](https://img.shields.io/badge/Tests-586%2F586%20Passed-emerald.svg)](workers/simt-worker/tests/)
[![Runtime](https://img.shields.io/badge/Runtime-Local--First%20ES2022-blueviolet.svg)](workers/simt-worker/)
[![Deploy](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-orange.svg)](workers/simt-worker/wrangler.toml)
[![License](https://img.shields.io/badge/License-MIT-gray.svg)](LICENSE)

**Cửu Châu Huyền Lục** is a local-first cultivation, commerce, and living-world sandbox built with pure ES2022 JavaScript. The browser is the default runtime. An optional Cloudflare Worker backend is available with `?mode=server`. The active implementation is under [`workers/simt-worker/`](workers/simt-worker/); the C# desktop implementation is a frozen archive.

## Features

| Area | Capabilities |
| --- | --- |
| **World and procedural map** | 132 settlements across 11 continents, including 6 starter villages; 12 factions; 51 mystic realms; 13 ley lines; 28 wonders; and 6 celestial phenomena. The HiDPI Canvas 2D ink-wash map includes a 4-corner map-first HUD, Fog of War, organic fractal coastlines, borderless ink typography, tile-cached terrain, and a local Web Audio meditative soundscape (`public/js/ambience-audio.js`). |
| **Cultivation, economy, and careers** | 8 Dao paths, 4 guilds, 111 items, 48 recipes, and 6 seeds. Features include multi-slot cultivation methods (`cultivation-methods.js`), scaling armor and elemental resistance mitigation (`skills/mitigation.js`), alchemy furnace and workshop evolution (`alchemy-furnace.js`, `crafting-workshop.js`, `workshop-evolution.js`), Heavenly Flames and mini-tribulations (`flame-tribulation.js`), Spirit Beasts, use-based Resistances and Dao Titles (`spirit-beasts.js`, `resistances-titles.js`), tactics/avatar/queue (`tactics-avatar-queue.js`), Reincarnation / *Phù Sinh Lục* (`reincarnation.js`), Intel Auction (`intel-auction.js`), Leisure activities (`leisure.js`), and Wild Harvest Marks (`wild-harvest-marks.js`). |
| **Dynamic Rift Gates (`E`–`S`)** | World-spawning gates with countdown timers, Red Gate retreat locks, Double Dungeon ancient altars, Dungeon Break market shocks, and autonomous NPC clearing (`gates.js`). |
| **Living NPC 2.0 and multi-beat event chronicle** | 20 heroes with 5 personas, ally/rival ripple effects, memory tags, two-way proposals, proactive encounters, and roaming stalls (`npc-interactions.js`); deterministic quick Đàm đạo dialogue (`npc-dialogue.js`); and structured multi-beat `beats[]` timelines (`event-beats.js`). |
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

- `npm test`: 685 automated tests covering the worker, world catalogs, gameplay systems, browser storage, and save compatibility.
- `npm run sync-assets`: verifies standalone assets and mirrors engine modules into `public/engine/` without deleting files.

## Repository structure

```text
cuu-chau-huyen-luc/
├── workers/simt-worker/          # Active ES2022 game and Cloudflare Worker package
│   ├── src/core/                 # Deterministic state, world catalogs, save codec, and summaries
│   ├── src/modules/              # Cultivation, economy, gates, NPCs, and event systems
│   ├── src/storage.js            # Optional Cloudflare KV save backend
│   ├── src/worker.js             # Worker fetch entry point
│   ├── public/js/                # Browser application, IndexedDB, audio, legal content, and save tools
│   ├── public/engine/            # Browser mirrors, including idb-store.js, save-codec.js, and save-summary.js
│   ├── scripts/sync-assets.mjs   # Asset verifier and browser-engine mirror
│   └── tests/                    # Node test suite
├── src/                          # Frozen legacy C# desktop archive
├── tests/                        # Frozen legacy C# tests
└── SimT.sln                      # Frozen legacy .NET solution
```

## Deployment

GitHub Pages serves the local-first game from `workers/simt-worker/public`. Asset URLs are relative to that folder, so the site works at a project URL such as `https://kzxl.github.io/cuu-chau-huyen-luc/`. Enable Pages with GitHub Actions as the source. The workflow in `.github/workflows/pages.yml` publishes `main` and leaves draft portrait folders out of the upload. Server mode (`?mode=server`) still needs the Cloudflare Worker.

```bash
cd workers/simt-worker
npx wrangler login
npm run deploy
```

For persistent server-mode saves, create a KV namespace and configure the `[[kv_namespaces]]` block in `workers/simt-worker/wrangler.toml`.

## License

MIT License. See [`LICENSE`](LICENSE).
