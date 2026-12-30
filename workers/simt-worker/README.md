# Cửu Châu Huyền Lục · SimT Huyền Huyễn (Local-First & Cloudflare Workers Pure-JS Core)

> **Scope Note:** The C# desktop/web branch (`src/SimT.*`, `tests/SimT.*`, `SimT.sln`, `*.cmd`) is **frozen (read-only)**. All active gameplay development happens in this standalone pure-JS ES2022 Xuanhuan core and web UI under `workers/simt-worker/`.

Zero-dependency ES2022 Xuanhuan game engine (*Cửu Châu & Bát Hoang*), running **Local-First in the browser** (`localStorage` + `.simt.json` export/import) and deployable directly to Cloudflare Workers (`*.workers.dev`) with zero `.NET` runtime required.

## Architecture

- `src/core/`: Deterministic PRNG (`rng.js`), 30-day calendar & 24 solar terms (`clock.js`), ledger (`ledger.js`), bounded state utilities (`state-utils.js`), 60 settlements (54 citadels + 6 starter villages with deterministic random spawn, Name + Gender only), 8 factions, 24 mystic realms, 8 ley lines, 6 celestial phenomena (`world-data.js` with O(1) lookup caches and memoized shortest paths), and serializable campaign state factory (`state.js`).
- `src/modules/`:
  - Economy, alchemy, crafting & spirit farming (`economy-data.js`, `economy.js`): 36 items (including regional materials & Gate Cores), 16 recipes.
  - Travel, mystic realms, `Lịch Luyện` (`experiencePoints`), multi-day Seclusion (`7/15/30` days), Fog of War discovery, & stroll encounters (`world-mystic.js`).
  - 20 heroes, 8 Xianxia Dao paths, 4 guilds, destiny perks, sects, NPC personas & deterministic ally/rival relations (`character-data.js`, `character-power.js`, `guilds.js`).
  - Living world simulation & espionage (`world-sim.js`), dynamic Solo Leveling-style Rift Gates `E..S` with Red Gate / Double Dungeon / Dungeon Break / NPC clearing (`gates.js`).
  - Living NPC 2.0 (`npc-interactions.js`): NPC memory tags, ally/rival ripple, 2-way interactive proposals (Gate co-op, trade/haggle, SOS rescue, spar duel), proactive city encounters, roaming specialty stalls, and live world feed.
  - Interactive events & progression (`adventures.js`, `auction-nemesis.js`, `abode-events.js`, `expansion-screens.js`).
  - VKTT-style multi-beat event chronicle helper (`event-beats.js`) emitting structured `beats[]` across interactive sessions and stroll outcomes.
  - Canonical 5-pillar / 14-screen hubs (`hub-screens.js`) and unified `SimEngine` facade (`engine.js`).
- `src/storage.js`: Pluggable `SaveStore` powered by `@kzxl/zerojs/storage`, supporting Cloudflare KV (`env.SIMT_SAVES`) with write coalescing (`setActive` merged into `put()` and unchanged-index skips) and an isolated per-client in-memory fallback.
- `src/worker.js`: Standard Cloudflare Workers `fetch(request, env, ctx)` entrypoint serving all `/api/*` routes (with `includeMap`/`activeScreenId` KV budget controls) and delegating static files to `env.ASSETS`.
- `src/dev-server.js`: Zero-dependency local Node HTTP adapter wrapping the exact `worker.fetch` handler on port `5185`.
- `public/`: Self-contained responsive Web UI with:
  - Procedural HiDPI Canvas 2D ink-wash map engine (`public/js/map-engine.js`, `public/js/map-canvas.js`, 24 scenic landmarks, village seals, Gate portals, on-demand route highlighting, cached Fog of War mask, organic fractal coastlines, and borderless ink typography).
  - VKTT-inspired 4-corner map-first layout (collapsible Hero Card, dismissible Starter Hint Card, 5-pillar nav cluster, bottom-left compact layer popover) and shared DOM helpers (`public/js/dom-utils.js`).
  - Local-First browser engine (`public/js/local-store.js`, `public/js/api.js`, ES import map + mirrored `public/engine/`), powered by `@kzxl/zerojs` v0.5 storage with write coalescing, quota-safe `localStorage` persistence, and `.simt.json` export/import (pass `?mode=server` to use `/api/*`).
  - VKTT multi-beat event chronicle timeline UI (`public/js/app.js`, `public/styles/app.css`).
- `scripts/sync-assets.mjs`: Non-destructive verifier & browser mirror syncing `src/core/`, `src/modules/`, and ZeroJs v0.5 vendor modules (`math`, `text`, `rng`, `result`, `graph`, `geom`, `async`, `bytes`, `resilience`, `storage`) into `public/engine/` and verifying self-hosted `.woff2` fonts (never overwrites `public/` from `src/SimT.Host.Web/`).

All files under `src/core/`, `src/modules/`, `src/storage.js`, and `src/worker.js` use standard Web/ES2022 APIs only (zero `node:*`, `process`, or `Buffer` usage).

## Local Preview

```bash
cd workers/simt-worker
npm run sync-assets
npm test
npm run dev
```

Open `http://127.0.0.1:5185/` (default Local-First mode) or `http://127.0.0.1:5185/?mode=server` (Worker `/api/*` mode).

## Verification

- `npm test`: **61/61** automated tests covering core determinism, pure-JS runtime guard, 60 settlements / 36 items / 16 recipes, MapScene/KV budget controls, static world atlas (`/api/world-atlas`) & compact map delta (`quotesKey`), `deep-perf-and-compact-map.test.mjs`, Fog of War & Seclusion, 8 Dao paths & 4 guilds, dynamic Gates (`E..S`, Red Gate, Double Dungeon, Dungeon Break), Local-First `localStorage` + `.simt.json` export/import, Living NPC 2.0, VKTT event beats, and ZeroJs v0.5 integration.
- `node scripts/sync-assets.mjs`: verifies standalone assets and mirrors browser engine files non-destructively.

## Deploy to Cloudflare Workers (`*.workers.dev`)

```bash
cd workers/simt-worker
npx wrangler login
npm run deploy
```

To persist saves across edge isolates in server mode, create a KV namespace (`npx wrangler kv namespace create SIMT_SAVES`) and uncomment the `[[kv_namespaces]]` section in `wrangler.toml`.
