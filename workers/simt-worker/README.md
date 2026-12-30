# Cửu Châu Huyền Lục · SimT Huyền Huyễn (Local-First & Cloudflare Workers Pure-JS Core)

> **Scope Note:** The C# desktop/web branch (`src/SimT.*`, `tests/SimT.*`, `SimT.sln`, `*.cmd`) is **frozen (read-only)**. All active gameplay development happens in this standalone pure-JS ES2022 Xuanhuan core and web UI under `workers/simt-worker/`.

Zero-dependency ES2022 Xuanhuan game engine (*Cửu Châu & Bát Hoang*), running **Local-First in the browser** (`localStorage` + `.simt.json` export/import) and deployable directly to Cloudflare Workers (`*.workers.dev`) with zero `.NET` runtime required.

## Architecture

- `src/core/`: Deterministic PRNG (`rng.js`), 30-day calendar & 24 solar terms (`clock.js`), ledger (`ledger.js`), bounded state utilities (`state-utils.js`), legacy save-code migration (`code-migrate.js`), 132 settlements on 11 continents (including 6 starter villages with deterministic random spawn, Name + Gender only), 12 factions, 50 mystic realms, 13 ley lines, 27 wonders, 6 celestial phenomena (`world-data.js` with O(1) lookup caches and memoized shortest paths; lands overseas in `world-regions.js`), and serializable campaign state factory (`state.js`).
- `src/modules/`:
  - Economy, alchemy, crafting & spirit farming (`economy-data.js`, `economy.js`, `spirit-vein.js`): 38 items (including regional materials, storage gear, & Gate Cores), 16 recipes, 6 seeds.
  - Constitutions & personal equipment (`constitutions.js`, `equipment.js`): 96+ unique constitutions across mortal/spirit/rare/sacred tiers and 7 equippable gear slots (sword, armor, mount, incense, pearl, ring, belt).
  - Travel, mystic realms, `Lịch Luyện` (`experiencePoints`), multi-day Seclusion (`7/15/30` days), Fog of War discovery, stroll encounters, realms view, & one-off wonder visits (`world-mystic.js`, `realms-screen.js`).
  - Strange tales met on strolls (`stroll-lore/`): `index.js` holds selection and progress. Each continent has one English-named data file (`central-earth.js`, `far-north.js`, `sacred-chant.js`, `myriad-isles.js`, `star-sands.js`, `mist-hidden.js`, `crimson-sun.js`, `thunder-plain.js`, `feathered-serpent.js`, `primordial-wilds.js`, `endless-night.js`) with tales, multi-act mysteries, trails to other continents, secret places, and relics. Schema keys stay English (`titleVi`, `hintVi`, `okVi`); player-facing text stays Vietnamese.
  - 20 heroes, local city NPCs, 8 Xianxia Dao paths, 4 guilds, destiny perks, sects, NPC personas & deterministic ally/rival relations (`character-data.js`, `character-power.js`, `local-npcs.js`, `guilds.js`).
  - Combat skills & auto-skill clash (`combat-skills.js`, `skills/`): 3-slot skill loadout, deterministic auto-selection across Gate floors and Arena fights, 6 skill combos, 3 evolutions, dual-element fusion, and enriched clash DTOs with 8 VFX profiles.
  - Wilderness, Bestiary, Cultivation Methods & Xianxia Progression (`wilderness.js`, `bestiary-data.js`, `cultivation-methods.js`, `alchemy-furnace.js`, `crafting-workshop.js`, `talisman-socketing.js`, `artifact-abode-wards.js`, `soul-puppets-wounds.js`, `heavenly-board.js`, `black-market-intel.js`, `social-dynamics.js`): 7 biomes, 21 monster families, 16 wild lairs, 11 Yêu tài, multi-slot methods with comprehension/affixes, alchemy furnace with flames/catalysts/pill quality, forge/desk upgrades with flaw-purify pity, runewords, natal artifacts, abode wards, soul puppets, Dao wounds, and 9-node Heavenly Board.
  - Spirit Beasts, Resistances & Dao Titles (`spirit-beasts.js`, `resistances-titles.js`): 8 beast lineages mapped from all 21 monster families with 3-tier branching evolutions (including hidden mythic branches unlocked by titles + catalysts), 3 tactical roles, guardian wound interception, Động Phủ `beastPen`, 4 use-based resistances, and 8 automatic achievement titles (incl. Perseverance qi-burn guard & taboo trade-off).
  - Tier S/A Crafting, Tactics & Reincarnation (`flame-tribulation.js`, `workshop-evolution.js`, `tactics-avatar-queue.js`, `reincarnation.js`): wild flame hunting/taming/fusion, pill & artifact mini-tribulations + Living Pills, tribulation sacrifice & realm suppression, deterministic material deconstruction/transmutation chains, named blueprints & growth gear forks, relic appraisal dossier, portable formation disks, External Incarnation (*Thân Ngoại Hóa Thân*), abode production queue & synergies, and **Luân Hồi / Phù Sinh Lục** life summary scroll & boon shop.
  - Living world simulation & espionage (`world-sim.js`), dynamic Solo Leveling-style Rift Gates `E..S` with Red Gate / Double Dungeon / Dungeon Break / NPC clearing (`gates.js`).
  - Living NPC 2.0 (`npc-interactions.js`) & quick deterministic virtual Đàm đạo dialogue (`npc-dialogue.js`): NPC memory tags, ally/rival ripple, 2-way interactive proposals, proactive city encounters, roaming specialty stalls, live world feed, and zero-API 2-line Đàm đạo exchanges with 5 contextual topics including playful banter.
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
  - Local-First browser engine (`public/js/local-store.js`, `public/js/api.js`, `public/js/settings.js`, ES import map + mirrored `public/engine/`), powered by `@kzxl/zerojs` v0.5 storage with write coalescing, quota-safe `localStorage` persistence, local preferences (`chatDialog`, `autoSkill`), and `.simt.json` export/import (pass `?mode=server` to use `/api/*`).
  - VKTT multi-beat event chronicle timeline UI, quick NPC Đàm đạo modal, and upgraded Gate/Arena clash VFX (`public/js/app.js`, `public/styles/app.css`).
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

1. Append a row to `REGION_CITY_SEEDS` at the end of the list with the next id (even when its continent has rows higher up), absolute map coordinates, specialties that are item names, and item ids for its local goods.
2. Add at least one route to `REGION_ROUTE_SEEDS`. Journeys between home cities must not become shorter through it.
3. Check that the city stands on land; adjust the coast if it does not.
4. For a wonder, add a row to `WONDERS` and the picture `public/assets/scenes/art/<code>.webp`. Other overseas cities use the picture of their continent.

### Add a strange tale

| Continent code | Lore file |
|---|---|
| `central_earth` | `central-earth.js` |
| `far_north` | `far-north.js` |
| `sacred_chant` | `sacred-chant.js` |
| `myriad_isles` | `myriad-isles.js` |
| `star_sands` | `star-sands.js` |
| `mist_hidden` | `mist-hidden.js` |
| `crimson_sun` | `crimson-sun.js` |
| `thunder_plain` | `thunder-plain.js` |
| `feathered_serpent` | `feathered-serpent.js` |
| `primordial_wilds` | `primordial-wilds.js` |
| `endless_night` | `endless-night.js` |

1. Edit the matching file in that table. Give the entry a new code that starts with `<continent>_`. Codes and continent ids are save data: never rename or remove one.
2. In a tale, each choice needs `label`, `hintVi`, `okVi`, and `gains`. Add `failVi` when the choice has a `check`. Set `cityId` when the text names a district or belongs to one city; players elsewhere on the continent then reach it by a day trip. Without `cityId`, use `{place}` for the district.
3. In a mystery, `flag` on an earlier choice opens the later choice that has the same value in `needs`. Only `end: 'good'` gives the relic.
4. Each relic has exactly one source: a mystery, a trail, or a secret place. Reward amounts are constants in `world-mystic.js`, not in the data.
5. Run `node scripts/sync-assets.mjs`, then `node --test tests/stroll-lore.test.mjs`.

To add a continent, also add an entry to `CONTINENTS` (camera position, zoom, picture), its coast to `CONTINENT_COASTS`, and its name to `CONTINENT_LABELS`.

`npm run sync-assets` copies the data to the browser engine. `tests/world-map.test.mjs` checks ids, routes, land, specialties, and pictures.

The full map is too large for one sharp bitmap. `drawGeographyCached` in `map-engine.js` always draws a small overview bitmap and covers the visible part with sharp tiles of a fixed 400 px. Each tile clips nearby coasts (`clipRing` in `map-geography.js`) so the GPU does not stroke the whole shoreline. While the view is moving, missing tiles stay on the overview or on a coarser cached tile; when the view settles, one new tile is painted per frame. The least recently used tiles are dropped when the pixel budget is exceeded; phones get a smaller budget.

## Lists and Details

Every screen uses one list style (`renderRowsSection` in `public/js/screen-renderer.js`): a compact row with the name, its key figures, and at most two direct commands. Selecting a row opens the detail panel, which shows every column and detail of the row and the commands that need a quantity. A screen can set `detailMode: 'none'` when its cards already hold everything.

## Estate, Crafts and Bazaar

The navigation group `group.trade` ("Cơ Nghiệp") has three tabs, built in `hub-screens.js`:

| Screen | Tab | Holds |
|---|---|---|
| `trade.estate` | Động Phủ | Cave abode, spirit vein, spirit fields, spirit stones and vault, recent income |
| `trade.crafts` | Bách Nghệ | Alchemy and forging, guild commissions, gathering, guilds |
| `trade.bazaar` | Phường Thị | Goods, auction, stalls, spirit ships, loan |

- `trade.treasury` is no longer a tab but still renders. Every `trade.*` screen accepts every trade command (`TRADE_VERB_SCREENS`), so older links and command ids keep working.
- Save fields keep their old names: `worldSim.playerBank` is the spirit vein (`spirit-vein.js`), its `branches` are the formation flags, `warehouses` are the vaults, and `caravans` are the spirit ships.
- `isSoldAt` in `economy-data.js` decides what a market sells: ordinary goods everywhere, epic and legendary items only in their origin cities. Anything the player carries can be sold in every city.

## Local Preview

```bash
cd workers/simt-worker
npm run sync-assets
npm test
npm run dev
```

Open `http://127.0.0.1:5185/` (default Local-First mode) or `http://127.0.0.1:5185/?mode=server` (Worker `/api/*` mode).

## Verification

- `npm test`: **444 automated tests (444 pass, 0 fail)** covering core determinism, pure-JS runtime guard, 132 settlements / 55 items / 30 recipes, world map data & old-save compatibility (`world-map.test.mjs`, `code-migrate.test.mjs`), strange tales, trails, city marks, and relics (`stroll-lore.test.mjs`, `city-marks.test.mjs`), constitutions & equipment (`constitutions.test.mjs`, `inventory-equipment.test.mjs`), wilderness/bestiary, cultivation methods, alchemy furnace, crafting workshop, runewords, artifacts/wards, soul puppets/wounds, heavenly board, Spirit Beasts, use-based Resistances & Dao Titles (`spirit-beasts*.test.mjs`, `resistances-titles.test.mjs`), Heavenly Flames, mini-tribulations, workshop evolution, tactics/avatar/queue, and Reincarnation / Phù Sinh Lục (`flame-tribulation.test.mjs`, `workshop-evolution.test.mjs`, `tier-s-crafting-integration.test.mjs`, `tactics-avatar-queue.test.mjs`, `reincarnation.test.mjs`, `tier-a-reincarnation-integration.test.mjs`), local NPCs, quick Đàm đạo dialogue, combat skills/clash VFX, UI declutter & screen invariants, Local-First `localStorage` + `.simt.json` export/import, and ZeroJs v0.5 integration.
- `node scripts/sync-assets.mjs`: verifies standalone assets and mirrors browser engine files non-destructively.

## Deploy to Cloudflare Workers (`*.workers.dev`)

```bash
cd workers/simt-worker
npx wrangler login
npm run deploy
```

To persist saves across edge isolates in server mode, create a KV namespace (`npx wrangler kv namespace create SIMT_SAVES`) and uncomment the `[[kv_namespaces]]` section in `wrangler.toml`.
