# Cửu Châu Huyền Lục · SimT Huyền Huyễn

[![Tests](https://img.shields.io/badge/Tests-61%2F61%20Passed-emerald.svg)](workers/simt-worker/tests/)
[![Runtime](https://img.shields.io/badge/Runtime-Local--First%20ES2022-blueviolet.svg)](workers/simt-worker/)
[![Deploy](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-orange.svg)](workers/simt-worker/wrangler.toml)
[![License](https://img.shields.io/badge/License-MIT-gray.svg)](LICENSE)

**Cửu Châu Huyền Lục** is a **Local-First Xuanhuan cultivation, commerce, and living-world sandbox RPG** built with zero-dependency **pure ES2022 JavaScript**. It runs directly in the browser with `localStorage` auto-save and portable `.simt.json` backup files, and deploys cleanly to **Cloudflare Workers** (`*.workers.dev`) without any `.NET` runtime or backend database.

> **Active Branch Notice:** Active development lives exclusively under [`workers/simt-worker/`](workers/simt-worker/). The original C#/.NET 8 WPF implementation (`src/SimT.*`, `tests/SimT.*`, `SimT.sln`) is kept as a frozen legacy archive.

---

## Key Features

| Pillar | Highlights |
| --- | --- |
| **World & Procedural Map** | **60 settlements** (54 citadels + 6 starter villages with Name + Gender deterministic random spawn), 8 factions, 24 mystic realms, 8 ley lines, 6 celestial phenomena, and **24 scenic landmarks** rendered on a HiDPI Canvas 2D ink-wash map with **on-demand route highlighting**, **Fog of War** exploration, **organic fractal coastlines**, **borderless ink typography**, and a **VKTT-inspired 4-corner map-first HUD** ([`map-engine.js`](workers/simt-worker/public/js/map-engine.js)). |
| **Cultivation, Economy & Careers** | **8 Xianxia Dao paths**, **4 guilds**, **36 items** (regional specialties & Gate Cores), **16 crafting/alchemy recipes**, **`Lịch Luyện` (`experiencePoints`) & multi-day Seclusion (`7/15/30` days)**, spirit farming, caravans, player stalls/banks, Cave Abode, **3-wave Heavenly Tribulation**, **3-floor Mystic Delves**, lifespan & generational inheritance, Grand Auction, Sect Tournaments, and Grand Calamity events. |
| **Dynamic Rift Gates (`E`–`S`)** | Solo Leveling-style Rift Gates spawn across the world with countdown timers, **Red Gate** retreat locks, **Double Dungeon** ancient altars, **Dungeon Break** regional market shocks, and autonomous NPC clearing ([`gates.js`](workers/simt-worker/src/modules/gates.js)). |
| **Living NPC 2.0** | 20 heroes with **5 personas** (`righteous`, `proud`, `pragmatic`, `martial`, `scheming`), deterministic ally/rival networks with ripple effects, per-NPC memory tags, **2-way interactive proposals** (Gate co-op, trade/haggle, SOS rescue, spar duel), proactive city encounters, roaming specialty stalls, and a live world feed ticker ([`npc-interactions.js`](workers/simt-worker/src/modules/npc-interactions.js)). |
| **VKTT Event Chronicle** | Structured multi-beat `beats[]` timelines and epilogue verdicts across Gates, Tribulations, Mystic Delves, Auctions/Ambushes, Tournaments, Stroll encounters, and NPC story arcs ([`event-beats.js`](workers/simt-worker/src/modules/event-beats.js)). |
| **Local-First Browser Engine** | Native ES `importmap` loading mirrored `src/core/`, `src/modules/`, and **`@kzxl/zerojs` v0.5** vendor modules (`math`, `text`, `rng`, `result`, `graph`, `geom`, `async`, `bytes`, `resilience`, `storage`) from `public/engine/`, with write coalescing, quota-safe `localStorage` persistence, KV budget optimizations, and `.simt.json` export/import ([`local-store.js`](workers/simt-worker/public/js/local-store.js)). Append `?mode=server` to run against the Worker `/api/*` backend instead. |

---

## Quick Start

Requires **Node.js 20+**.

```bash
git clone https://github.com/kzxl/cuu-chau-huyen-luc.git
cd cuu-chau-huyen-luc/workers/simt-worker
npm run sync-assets
npm test
npm run dev
```

Open `http://127.0.0.1:5185/` (default **Local-First** mode) or `http://127.0.0.1:5185/?mode=server` (Worker `/api/*` mode).

### Verification

- `npm test`: runs **61 automated tests** covering deterministic RNG/state hashing, Worker runtime purity (zero `node:*`, `process`, or `Buffer` leaks), 60 settlements / 36 items / 16 recipes, MapScene/KV budget optimizations, static world atlas (`/api/world-atlas`) & compact map delta (`quotesKey`), `formatInt` currency formatting, zero-alloc Canvas 2D / search caches, Fog of War & Seclusion, 8 Dao paths & 4 guilds, Dynamic Gates, Living NPC 2.0, VKTT event beats, Local-First `localStorage` / `.simt.json` round-trips, and ZeroJs v0.5 integration.
- `npm run sync-assets`: non-destructively verifies standalone UI assets, self-hosted `.woff2` fonts, and mirrors the pure-JS engine + ZeroJs vendor modules into `public/engine/`.

---

## Deploy to Cloudflare Workers (`*.workers.dev`)

```bash
cd workers/simt-worker
npx wrangler login
npm run deploy
```

To persist saves across edge isolates in server mode (`?mode=server`), create a KV namespace (`npx wrangler kv namespace create SIMT_SAVES`) and uncomment the `[[kv_namespaces]]` block in [`workers/simt-worker/wrangler.toml`](workers/simt-worker/wrangler.toml).

---

## Repository Structure

```text
cuu-chau-huyen-luc/
├── workers/simt-worker/          # Active codebase (Pure ES2022 Xuanhuan engine + Web UI)
│   ├── src/core/                 # PRNG, 30-day calendar, ledger, world data, state factory
│   ├── src/modules/              # Economy, cultivation, guilds, gates, Living NPC 2.0, VKTT beats, SimEngine
│   ├── src/storage.js            # Cloudflare KV + in-memory save store (server mode)
│   ├── src/worker.js             # Cloudflare Workers fetch() entrypoint
│   ├── src/dev-server.js         # Local HTTP dev wrapper (port 5185)
│   ├── public/                   # Standalone Web UI, HiDPI map canvas, Local-First store & mirrored engine/
│   ├── scripts/sync-assets.mjs   # Non-destructive asset verifier & browser engine mirror
│   └── tests/                    # 61-test Node test suite
├── src/                          # Frozen legacy C#/.NET 8 WPF archive
├── tests/                        # Frozen legacy C# tests
└── SimT.sln                      # Frozen legacy .NET solution
```

For detailed module documentation inside the active worker package, see [`workers/simt-worker/README.md`](workers/simt-worker/README.md).

---

## License

MIT License — see [`LICENSE`](LICENSE).
