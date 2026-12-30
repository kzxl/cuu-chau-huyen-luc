# Cửu Châu Huyền Lục · SimT Huyền Huyễn (Local-First & Cloudflare Workers Pure-JS Core)

> **Scope Note:** The C# desktop/web branch (`src/SimT.*`, `tests/SimT.*`, `SimT.sln`, `*.cmd`) is **frozen (read-only)**. All active gameplay development happens in this standalone pure-JS ES2022 Xuanhuan core and web UI under `workers/simt-worker/`.

Zero-dependency ES2022 Xuanhuan game engine (*Cửu Châu & Bát Hoang*), running **Local-First in the browser** (`localStorage` + `.simt.json` export/import) and deployable directly to Cloudflare Workers (`*.workers.dev`) with zero `.NET` runtime required.

## Architecture

- `src/core/`: Deterministic PRNG (`rng.js`), 30-day calendar & 24 solar terms (`clock.js`), ledger (`ledger.js`), bounded state utilities (`state-utils.js`), 113 settlements on 11 continents (including 6 starter villages with deterministic random spawn, Name + Gender only), 12 factions, 40 mystic realms, 13 ley lines, 24 wonders, 6 celestial phenomena (`world-data.js` with O(1) lookup caches and memoized shortest paths; lands overseas in `world-regions.js`), and serializable campaign state factory (`state.js`).
- `src/modules/`:
  - Economy, alchemy, crafting & spirit farming (`economy-data.js`, `economy.js`): 36 items (including regional materials & Gate Cores), 16 recipes.
  - Travel, mystic realms, `Lịch Luyện` (`experiencePoints`), multi-day Seclusion (`7/15/30` days), Fog of War discovery, stroll encounters, & one-off wonder visits (`world-mystic.js`).
  - 20 heroes, 8 Xianxia Dao paths, 4 guilds, destiny perks, sects, NPC personas & deterministic ally/rival relations (`character-data.js`, `character-power.js`, `guilds.js`).
  - Living world simulation & espionage (`world-sim.js`), dynamic Solo Leveling-style Rift Gates `E..S` with Red Gate / Double Dungeon / Dungeon Break / NPC clearing (`gates.js`).
  - Living NPC 2.0 (`npc-interactions.js`): NPC memory tags, ally/rival ripple, 2-way interactive proposals (Gate co-op, trade/haggle, SOS rescue, spar duel), proactive city encounters, roaming specialty stalls, and live world feed.
  - Interactive events & progression (`adventures.js`, `auction-nemesis.js`, `abode-events.js`, `expansion-screens.js`).
  - VKTT-style multi-beat event chronicle helper (`event-beats.js`) emitting structured `beats[]` across interactive sessions and stroll outcomes.
  - Canonical 5-pillar / 14-screen hubs (`hub-screens.js`) and unified `SimEngine` facade (`engine.js`).
- `src/storage.js`: Pluggable `SaveStore` powered by `@kzxl/zerojs/storage`, supporting Cloudflare KV (`env.SIMT_SAVES`) with write coalescing: during play the save index is written at most once a minute per client, and the save list reads current values from the saves themselves.
- `src/memory-saves.js`: Volatile fallback used when no KV namespace is bound. Bounded in total and per client; the least recently used clients are dropped first.
- `src/client-lock.js`: Serializes the load, change, and save cycle of each client. The lock covers one Worker isolate only; strict ordering across isolates would need a Durable Object.
- `src/worker.js`: Standard Cloudflare Workers `fetch(request, env, ctx)` entrypoint serving all `/api/*` routes (with `includeMap`/`activeScreenId` KV budget controls) and delegating static files to `env.ASSETS`.
- `src/dev-server.js`: Zero-dependency local Node HTTP adapter wrapping the exact `worker.fetch` handler on port `5185`.
- `public/`: Self-contained responsive Web UI with:
  - Procedural HiDPI Canvas 2D ink-wash map engine (`public/js/map-engine.js`, `public/js/map-canvas.js`, coastlines and place names in `public/js/map-geography.js`, scenic landmarks, village seals, Gate portals, on-demand route highlighting, cached Fog of War mask, tile-cached terrain, organic fractal coastlines, and borderless ink typography).
  - City and wonder pictures: `public/assets/scenes/art/<code>.webp`, one file per picture code.
  - VKTT-inspired 4-corner map-first layout (collapsible Hero Card, dismissible Starter Hint Card, 5-pillar nav cluster, bottom-left compact layer popover) and shared DOM helpers (`public/js/dom-utils.js`).
  - Phone and tablet layout (`public/styles/mobile.css`): bottom tab bar, bottom sheets, and touch-sized controls. Its media query must match `COMPACT_LAYOUT_QUERY` in `dom-utils.js`.
  - One light UI theme (`public/styles/tokens.css`). Red (`--seal`) is reserved for the primary action and danger; selection uses `--selected`.
  - Local-First browser engine (`public/js/local-store.js`, `public/js/api.js`, ES import map + mirrored `public/engine/`), powered by `@kzxl/zerojs` v0.5 storage with write coalescing, quota-safe `localStorage` persistence, and `.simt.json` export/import (pass `?mode=server` to use `/api/*`).
  - VKTT multi-beat event chronicle timeline UI (`public/js/app.js`, `public/styles/app.css`).
- `scripts/sync-assets.mjs`: Non-destructive verifier & browser mirror syncing `src/core/`, `src/modules/`, and ZeroJs v0.5 vendor modules (`math`, `text`, `rng`, `result`, `graph`, `geom`, `async`, `bytes`, `resilience`, `storage`) into `public/engine/` and verifying self-hosted `.woff2` fonts (never overwrites `public/` from `src/SimT.Host.Web/`).

All files under `src/core/`, `src/modules/`, `src/storage.js`, and `src/worker.js` use standard Web/ES2022 APIs only (zero `node:*`, `process`, or `Buffer` usage).

## World Map

The world is 7200x4200 units. All continents are invented. The original continent (cities 1..60, realms 1..24) keeps its shape and sits at `HOME_SHIFT`.

| File | Content |
|---|---|
| `src/core/world-data.js` | Home continent, merged catalogs, routes, `citiesNear` / `realmsNear` (same continent, used by random events), `gateWorldPosition` (gate positions are derived, not read from the save) |
| `src/core/world-regions.js` | Canvas size, continents, overseas factions, cities, routes, realms, ley lines, wonders, picture lookup (`artOfCity`) |
| `public/js/map-geography.js` | `CONTINENT_COASTS`, `ISLE_COASTS`, islands, ranges, rivers, labels; `buildGeography()` returns the shapes to draw |
| `public/js/map-events.js` | `collectMapEvents` lists what is happening and where; `layoutPointers` places the "!" markers that point at events outside the view, clear of the panels on top of the map |

Ids are save data: append new ones, never renumber or leave a gap.

To add a city:

1. Append a row to `REGION_CITY_SEEDS` with the next id, absolute map coordinates, specialties that are item names, and item ids for its local goods.
2. Add at least one route to `REGION_ROUTE_SEEDS`. Journeys between home cities must not become shorter through it.
3. Check that the city stands on land; adjust the coast if it does not.
4. For a wonder, add a row to `WONDERS` and the picture `public/assets/scenes/art/<code>.webp`. Other overseas cities use the picture of their continent.

To add a continent, also add an entry to `CONTINENTS` (camera position, zoom, picture), its coast to `CONTINENT_COASTS`, and its name to `CONTINENT_LABELS`.

`npm run sync-assets` copies the data to the browser engine. `tests/world-map.test.mjs` checks ids, routes, land, specialties, and pictures.

The full map is too large for one sharp bitmap. `drawGeographyCached` in `map-engine.js` always draws a small overview bitmap and covers the visible part with sharp 800-unit tiles. Tile painting stops after about 10 ms per frame, so only a few tiles are painted at a time and the overview shows until the rest are ready. The least recently used tiles are dropped when the pixel budget is exceeded; phones get a smaller budget.

## Lists and Details

Every screen uses one list style (`renderRowsSection` in `public/js/screen-renderer.js`): a compact row with the name, its key figures, and at most two direct commands. Selecting a row opens the detail panel, which shows every column and detail of the row and the commands that need a quantity. A screen can set `detailMode: 'none'` when its cards already hold everything.

## Local Preview

```bash
cd workers/simt-worker
npm run sync-assets
npm test
npm run dev
```

Open `http://127.0.0.1:5185/` (default Local-First mode) or `http://127.0.0.1:5185/?mode=server` (Worker `/api/*` mode).

## Verification

- `npm test`: 92 automated tests covering core determinism, pure-JS runtime guard, 113 settlements / 36 items / 16 recipes, world map data & old-save compatibility (`world-map.test.mjs`), map event pointers (`map-events.test.mjs`), relation diagram & family tree (`relationship-ui.test.mjs`), MapScene/KV budget controls, static world atlas (`/api/world-atlas`) & compact map delta (`quotesKey`), `deep-perf-and-compact-map.test.mjs`, Fog of War & Seclusion, 8 Dao paths & 4 guilds, dynamic Gates (`E..S`, Red Gate, Double Dungeon, Dungeon Break), Local-First `localStorage` + `.simt.json` export/import, Living NPC 2.0, VKTT event beats, and ZeroJs v0.5 integration.
- `node scripts/sync-assets.mjs`: verifies standalone assets and mirrors browser engine files non-destructively.

## Deploy to Cloudflare Workers (`*.workers.dev`)

```bash
cd workers/simt-worker
npx wrangler login
npm run deploy
```

To persist saves across edge isolates in server mode, create a KV namespace (`npx wrangler kv namespace create SIMT_SAVES`) and uncomment the `[[kv_namespaces]]` section in `wrangler.toml`.
