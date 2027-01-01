# Đồng Hành Chi Binh & Luyện Khí Upgrade Spec

> Synthesized from parallel `z-crew` audit wave `luyen-khi-audit` (`codex-reviewer`, `claude-lead`, `codex-dev`).

## 1. Verified Bugs & Gaps to Fix First

| ID | Finding | Anchor | Priority |
| :--- | :--- | :--- | :--- |
| **B1** | `recordGearDeed(state, 'weapon' \| 'tool', ...)` uses non-existent slot keys (`EQUIP_SLOTS` has `sword`, `armor`, etc.) — deeds in secret realms & wilderness are silently dropped. | `adventures.js:950, 1027`; `wilderness.js:811, 879, 905` | P0 |
| **B2** | Realm breakthrough tribulation tempering does not record into weapon history. | `adventures.js:355-361` | P0 |
| **B3** | Reincarnation clears `state.bag` (`:424`) without clearing stale `gearProvenance.slots` / `bagQueue` entries. | `reincarnation.js:397`, `gear-provenance.js:322` | P0 |
| **B4** | Fame scales too fast (`+4` per normal kill → tier 3 in ~25 kills); evolving titles must derive from `milestones`/`tally`, not fame. | `character/combat.js:762` | P1 |
| **G1** | Only 3 of 7–8 weapons have forging recipes (`#16`, `#71`, `#76`); `#16` has two recipes producing the same fixed ID. No ascension path for starter weapons. | `economy-data.js:77, 146, 166, 179` | P1 |
| **G2** | Artifact grade caps at `4` (Thiên Phẩm); `WORKSHOP_CAPS` limits bonus affixes rather than weapon ascension tier. | `artifact-abode-wards.js:25-31`, `crafting-workshop.js:96` | P1 |
| **G3** | UI is fragmented across `self.inventory` (equip/socket/provenance collapsed to 4 history entries) and `trade.crafts` (6 chips, forging/evolution), with no direct "Nâng cấp vũ khí đang cầm" CTA. | `screen-renderer.js:1155-1275`, `trade-hubs.js:519-624` | P1 |

---

## 2. Core Architecture: Provenance Record = Weapon Soul

Extend the existing provenance record (already migrated automatically on equip/unequip via `SLOT_STORES.provenance` in `gear-memory.js:26`). Do **not** create a second slot store, a second tier axis, or a second maker system.

- **Ascension (`ARTIFACT_GRADES` 0 → 5)**:
  - Grade 0 `Phàm Khí` → Grade 1 `Linh Khí` (label polish from `Hoàng Phẩm`, code `yellow` preserved) → Grade 2 `Huyền Khí` → Grade 3 `Địa Khí` → Grade 4 `Thiên Khí` → **Grade 5 `Tiên Khí`** (new, `minRealm: 4`, triggers Thiên Kiếp tôi binh via existing `queueArtifactTribulation`).
- **Dung Luyện / Thực Binh (`artifact:devour:<slot>:<itemId>`)**:
  - Consume a spare weapon from bag via `afterGearRemoved(state, id, { preferFresh: false })`.
  - Add per-weapon `kiUan` (`DECONSTRUCT_TABLE` essence + `40 * grade`) and transfer `25%` fame, increment `tally.devoured`, append history `"Thực {name} [LOT]"`.
  - `refineArtifactSlot` accepts accumulated `kiUan` to substitute one `reqMaterials` group while keeping realm, spiritQi, and liquid fee requirements.
- **Binh Lịch (`src/modules/weapon-chronicle.js`, pure)**:
  - Bounded `milestones` map (`first_blood`, `hundred_battles`, `demon_slayer`, `boss_bane`, `thunder_forged`, `realm_witness`, `last_stand`, `devourer`, `reforged_by`, `crossed_life`, `runeword_awakened`).
  - `smiths[]` (capped at 5) for repair/reforge lineage.
  - Derived `displayName(record, grade)` combining highest-priority epithet + grade prefix + base name / inscribed `「customName」`.
- **Vết Nứt → Lôi Văn**:
  - Cracked tribulation pushes `{ day, cause }` into `scars` (max 3, `-2` combat each).
  - Surviving the next tribulation transforms scars into **Lôi Văn** (`+3` combat each).
  - `artifact:mend` repairs a scar and records the smith in `smiths[]`.
- **Khí Linh Ngủ (`dormantSpirit`)**:
  - Switching natal weapon snapshots `natalSpiritLevel`/element onto `record.dormantSpirit`; re-binding restores it at `-1` level penalty instead of `-2`.
- **Truyền Thừa (`boon_heirloom_weapon`)**:
  - Add to `REINCARNATION_BOONS` (cost ~`75`). Carries the heirloom weapon record across rebirth with `grade = floor(grade / 2)`, increments `lives`, grants `crossed_life` milestone, preserves full history & fame.
  - Reset stale `slots` / `bagQueue` on rebirth (fix **B3**), retiring old legends to `past_life`.
- **Bonus Cap**:
  - Consolidate new combat bonuses inside `computeProvenanceBonuses` with a hard cap (proposed: `30`) in `character/combat.js:166`.
  - Update `upgradeScore` / `isUpgraded` in `gear-memory.js:186-209` to reflect `tally`, `scars`, and `lives`.

---

## 3. Unified UI: "Lò Luyện & Binh Phổ"

Keep `trade.crafts` **6-chip invariant** intact and socket commands inside `self.inventory`. Add one focused, quiet, dense sumi-e **weapon card/drawer** (`390px`-friendly single column):

1. **Header**: Evolved title (`displayName`), custom inscription, grade badge, slot, compact LOT & key combat stat.
2. **Thăng Phẩm**: Progress bar `grade → grade+1`, `kiUan` & material status, primary CTA **"Nâng cấp vũ khí đang cầm"**.
3. **Dung Luyện / Bổ Trợ**: Secondary previewed actions (feed spare weapon, mend scar, Khí Văn, blueprint/fork).
4. **Socket / Phù**: Inline socket slots + existing `socket:*` / `unsocket:*` commands.
5. **Binh Lịch**: Scrollable timeline (latest milestones visible, expandable full history).
6. **Khắc Văn**: Inline rename with preview & validation reusing `workshop:inscribe`.

---

## 4. Disjoint `z-crew` Execution Slices

| Slice | Scope | Allowed Files | Depends On |
| :--- | :--- | :--- | :--- |
| **LK-S0** | Fix **B1** (`weapon`/`tool` → `sword`) & **B2** (tribulation tempering deed) | `adventures.js`, `wilderness.js`, `tests/gear-deed-slot.test.mjs` | — |
| **LK-S1** | New pure `weapon-chronicle.js` + hook into `gear-provenance.js` & `gear-memory.js` (`upgradeScore`/`isUpgraded`, cap 30) | `modules/weapon-chronicle.js`, `gear-provenance.js`, `gear-memory.js`, `tests/weapon-chronicle.test.mjs` | LK-S0 |
| **LK-S2** | Grade 5 `Tiên Khí`, `artifact:devour`, `artifact:mend`, `dormantSpirit` snapshot | `artifact-abode-wards.js`, `tests/artifact-ascension.test.mjs` | LK-S1 |
| **LK-S3** | Tribulation scar → Lôi Văn upgrade | `flame-tribulation.js`, `engine/command-registry.js`, `tests/flame-scars.test.mjs` | LK-S1 |
| **LK-S4** | `boon_heirloom_weapon` + fix **B3** rebirth cleanup | `reincarnation.js`, `tests/reincarnation-heirloom.test.mjs` | LK-S1 |
| **LK-S5** | Wire `last_stand`/`boss_bane` in combat + unified "Lò Luyện & Binh Phổ" UI card | `equipment.js`, `gear-loadout.js`, `character/combat.js`, `public/js/screen-renderer.js`, `public/styles/app.css`, `tests/weapon-crafting-ui.test.mjs` | LK-S2–S4 |

`LK-S2`, `LK-S3`, and `LK-S4` run in parallel once `LK-S1` merges.
