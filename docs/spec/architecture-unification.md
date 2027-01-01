# SimT Worker — Architecture Unification & Generics Blueprint

> Synthesized from parallel `z-crew` audit wave `arch-unify-audit` (`codex-reviewer`, `claude-lead`, `codex-dev`).

## 1. Verified Drift & Duplication Hotspots

| Area | Count / Evidence | Real Impact |
| :--- | :--- | :--- |
| Local bag helpers (`bagQty`, `addBagItem`, `consumeBag`) | **32** modules bypass `core/inventory-bag.js` | Divergent string-key cleanup, stock checks, and error handling |
| Ad-hoc `split(':')` command parsing | **47** modules | Preview vs execute can parse colons/trailing arguments differently |
| Local math/number helpers (`clamp`, `round2`, `signed`, `int`, `num`) | **18** modules | Subtle `NaN`/rounding divergence |
| Contradictory elemental tables | `core/elements.js:100` (1-to-1, thunder/moon/void = neutral) vs `skills/catalog.js:300-308` (multi-target, includes thunder/moon) | `qi-circuit` and combat disagree on thunder/moon matchups |
| Divergent `compute*Bonuses` key names | `combatBonus`/`combat`/`combatPower`, `expBonusPct`/`expPct`/`expMultBonus`/`exp`, `daoHeartBonus`/`daoHeart`, `fatigueReductionPct`/`fatigueRed`/`fatigueCutPct`, `breakthroughBonus`/`breakthroughPct` | Every consumer manually remaps keys |
| Real formula drift | (a) Meditation (`world/cultivation.js:384`) misses `qi-circuit`, `ward/spirit disk`, and `leisure` `expBonusPct`; (b) Cultivation wound mitigation omits titles & resistances (`world/cultivation.js:126`); (c) **5 different `maxQi` cap formulas**; (d) `breakthrough-ritual.js` vs `world/cultivation.js:183-206` use different bonus sources | Players see inconsistent numbers across screens |
| Dead/unwired bonuses | `formations.js` (`expBonusPct`, `heartDemonGuard`, `combatPower`); `talisman-socketing.js` + `heavenly-board.js` (`daoHeartBonus`); `workshop-evolution.js` (`daoHeartBonus`, `fatigueReductionPct`, `delveBonusPct`) | Features promise bonuses that never reach combat/cultivation/breakthrough |
| Duplicated rank/tier ladders & realm names | `comprehensionMeta`, `getLegendTier`, `resistances-titles.js:217`; 4 duplicated `REALM_NAMES_VI` arrays (`city-finds`, `world-sim/npcs`, `core/save-summary`, `treasures`) bypass `core/rank-ladder.js` | Repeated boilerplate |
| UI/CSS god files | `screen-renderer.js` (`2,016` lines), `screen-sections.js` (`723` lines), `app.css` (`7,612` lines, **0** raw hex bypasses), `mobile.css` (`1,153` lines) | Slow iteration, repeated button/chip/card/progress/picker markup |

---

## 2. Minimal High-NEV Generic Primitives

Only introduce abstractions where **>=3 real consumers** benefit (zero shallow wrapper hell):

1. **`src/core/modifiers.js` (~80 lines) — Bonus Vector & Modifier Ledger**
   - Canonical frozen keys: `combat`, `expPct`, `daoHeart`, `breakthroughPct`, `maxQi`, `fatigueCutPct`, `delvePct`, `woundMitigationPct`, `qiRegen`.
   - `addVec`, `scaleVec`, `capVec`, `MODIFIER_SOURCES`, `collectModifiers(state, channel)` returning `{ total, rows[] }` (also feeds transparent breakdown UI!).
   - Keep existing `compute*Bonuses` internals intact; wrap each in a 3–5 line adapter inside `MODIFIER_SOURCES`.
2. **`src/core/elements.js` — Single Elemental Truth**
   - Add `ELEMENT_COUNTERS_EXT` (multi-target, including `thunder` & `moon` once confirmed) + `counters(a, b)` + `elementMatchup(a, b)`.
   - Replace `skills/catalog.js:300-308`, `toLowerCase()` checks in `skills/combat.js:51` & `skills/mitigation.js:4,53`, and raw string checks in `flame-tribulation.js:104` & `cultivation-methods.js:338`.
3. **`src/core/rank-ladder.js` — Generalized `rankFor` & `realmNameVi`**
   - Add `key = 'minXp'` parameter to `rankFor(value, ranks, key)` and export `realmNameVi`.
   - Reuse in `comprehensionMeta`, `getLegendTier`, `resistances-titles.js`, and all 4 realm-name arrays.
4. **`src/core/player-stats.js` — Single `effectiveMaxQi(state)`**
   - Powered by `collectModifiers(state, 'qi').total.maxQi`, replacing 5 inconsistent cap formulas.
5. **Reuse `src/core/inventory-bag.js` everywhere**
   - Delete local `bagQty`/`addBagItem`/`consumeBag` copies across the 32 modules incrementally (keeping module-specific error messages via existing options).
6. **UI DOM Primitives (extend `public/js/screen-sections.js`)**
   - Reuse existing `progressBar`, `tagChip`, `pips`, `renderActionChips`, `renderBagGrid`; add small stateless helpers only where duplicated (`actionButton`, `cardShell`, `kpiStrip`, `emptyState`).

**Explicitly deferred (low NEV / high migration risk):** merging all 5 `slotKey`-keyed equipment maps into one save schema (would require `code-migrate.js` rewrite for mostly aesthetic gain), and a single generic command-string parser (grammars differ genuinely across modules — instead keep each `preview*`/`execute*` pair sharing one local parser).

---

## 3. Phased Migration Waves (`z-crew`, disjoint `allowedFiles`)

| Wave | Scope | Risk | Contract Gate |
| :--- | :--- | :--- | :--- |
| **AU-W0** | Lock baseline snapshot tests for combat breakdown, seclusion vs meditation EXP, breakthrough score, `maxQi` | None | `combat-mitigation-and-balance`, `cultivation-pacing`, `breakthrough-ritual` |
| **AU-W1** | Parallel pure core: `core/modifiers.js`, `core/elements.js` (`ELEMENT_COUNTERS_EXT`), `core/rank-ladder.js` (`rankFor` key + `realmNameVi`) | Low | New unit tests |
| **AU-W2** | Migrate consumers onto core (`skills/*`, `flame-tribulation`, `cultivation-methods`, `gear-provenance`, `resistances-titles`, 4 realm-name tables) | Low | `combat-skills-and-clash`, `cultivation-methods` |
| **AU-W3** | Wire `collectModifiers(state, 'combat')` into `character/combat.js` (remove double workshop cap, keep exact output shape) | Medium | W0 snapshots match 100% |
| **AU-W4** | Wire `collectModifiers` into `world/cultivation.js` & `world/breakthrough-ritual.js`; fix meditation `qi-circuit` drift & wound mitigation parity (separate commits) | Medium | `cultivation-pacing`, `breakthrough-ritual` |
| **AU-W5** | `effectiveMaxQi(state)` across 5 callers + wire/prune dead bonuses (`formations`, `socket/board daoHeart`, `workshop-evo`) | Medium | `abode-depth`, `depth-synergy` |
| **AU-W6** | Incremental `bagQty`/`consumeBag` cleanup across the 32 modules (batches of 5–6 modules per wave) + stateless UI helper consolidation | Low | Full `npm test` |
