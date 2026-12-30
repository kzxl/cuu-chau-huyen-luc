# Prompt tạo ảnh SimT

Giữ cùng một phong cách cho chân dung và icon vật phẩm. Tham chiếu đồ họa nhân vật của **Tale of Immortal (鬼谷八荒)**: tranh nhân vật bán thân, nét mực rõ, màu vẽ dịu, nền giấy xám có núi thủy mặc mờ. Không chép nhân vật, trang phục hay giao diện của game đó.

Không dùng lại ảnh chân dung SimT cũ làm mẫu chất liệu. Bộ cũ nghiêng về màu nước nâu, khác nét mực và nền giấy xám của Tale of Immortal.

Lưu file:

- Chân dung: `workers/simt-worker/public/assets/scenes/portraits/<code>.webp`
- Icon gốc: `workers/simt-worker/art-src/icons/items/<code>.png`
- Icon túi: `workers/simt-worker/public/assets/icons/items/<code>.webp`

## Phong cách dùng chung

```text
Style lock, Tale of Immortal character-art reference:
- Hand-painted Chinese xianxia illustration.
- Clean dark ink contour lines, soft painted shading inside the lines.
- Muted palette: paper grey, slate blue, ink black, pale gold, ochre, a little cinnabar.
- Background is cool paper grey #e9e6e2 with a faint misty ink-mountain wash, not warm brown rice paper.
- Paper grain is visible. No neon, no 3D, no pixel art, no chibi, no photoreal, no western dark fantasy.
- No text, no letters, no numbers, no watermark, no signature, no UI frame.
```

## Prompt chân dung

```text
Use the built-in image generation tool once per character. Do not commit. Do not edit source files.

Draw a half-body xianxia cultivator portrait in the Tale of Immortal character-art style:
clean ink outlines, softly painted face and layered robes, flowing hair, a small hair ornament or ribbon when it fits the role.
Head and shoulders fill the frame, slight three-quarter view, eyes readable.
Cool paper-grey background #e9e6e2 with a faint shan-shui wash. No scenery clutter, no text, no circle crop.

Keep each face, age, gender, and silhouette distinct. Redo any image that looks like loose brown watercolor, anime, or a copy of an existing game character.
```

## Prompt icon vật phẩm

```text
The workspace can be written. Do not stop because the sandbox looks read-only. Generate first, then copy.

Task: create square inventory icons. Do not commit. Do not edit source files, tests, HTML, CSS, or JS.

Use the built-in image generation tool once per item. Match the Tale of Immortal character-art medium:
clean dark ink outlines, soft painted color inside the lines, muted slate and ochre, cool paper-grey background #e9e6e2 with a very faint ink wash.
Do not copy any Tale of Immortal item, character, or UI.

Save each PNG as:
workers/simt-worker/art-src/icons/items/<code>.png

Icon rules for every image:
- Square, one centered object, the object fills most of the square and stays readable at 48px.
- Cool paper-grey background fills the canvas. A soft ground shadow is fine.
- No distant landscape, pavilion, waterfall, or scenery behind the object.
- No text, no letters, no numbers, no watermark, no signature, no UI frame, no black background, no gold ARPG border.
- Distinct from the other items.

Redo any image that has text, a warm brown wash, a dark background, a frame, scenery, the wrong object, or a western RPG look.
```

## Món và chủ thể

1. `spirit_rice` — small celadon bowl of pale spirit rice, a few grains.
2. `bamboo_dew_tea` — bamboo cup of pale green dew tea, faint steam.
3. `cloud_brocade_silk` — folded bolt of cloud-pattern silk.
4. `sea_salt` — cluster of pale sea-salt crystals.
5. `purple_herbs` — tied bundle of purple-leaf medicinal herbs.
6. `dark_iron_armor` — black lamellar Chinese armor vest with faint talisman marks.
7. `crimson_spirit_horse` — red-maned spirit horse head and neck, calm.
8. `agarwood` — dark fragrant agarwood chunk.
9. `night_pearl` — luminous night pearl on a small wooden stand.
10. `qi_refining_pill` — one pale jade cultivation pill in a tiny dish.
11. `origin_pill` — one warm cinnabar recovery pill.
12. `foundation_pill` — one deep blue foundation pill.
13. `spirit_jade` — translucent spirit jade nugget.
14. `fire_spirit_jade` — red fire-spirit ore with a warm core.
15. `mystic_ice_crystal` — clear blue ice crystal.
16. `sword_blank` — unfinished straight Chinese jian blank, simple grip.
17. `ward_talisman` — yellow paper protective talisman with red seal marks, no readable writing.
18. `scripture_scroll` — worn Dao scripture scroll, partly unrolled, no readable characters.
19. `dragon_pearl_shard` — broken dragon-pearl shard, gold and crimson.
20. `qi_gathering_powder` — small paper medicine packet of pale powder.
21. `amber_crystal` — amber stone with a tiny sealed insect.
22. `mist_spirit_tea` — shallow cup of misty mountain tea.
23. `silver_silk` — coil of silver silkworm thread.
24. `breakthrough_pill` — one violet breakthrough pill.
25. `clear_mind_pill` — one pale blue-green calming pill.
26. `core_forming_pill` — one golden core pill.
27. `nascent_soul_pill` — one rose-gold nascent-soul pill.
28. `tribulation_ward` — crimson tribulation talisman with gold marks, no readable writing.
29. `spirit_bamboo` — short green spirit bamboo segment with one leaf.
30. `sea_pearl` — open shell holding a soft pearl.
31. `dark_iron_ore` — dark raw iron ore chunk.
32. `desert_licorice` — desert licorice root with small leaves.
33. `jade_dew_flower` — pale dew flower with a jade center.
34. `lesser_beast_core` — dull brown low-grade beast core.
35. `middle_beast_core` — brighter violet mid-grade beast core.
36. `thunder_core` — dark thunder core with a gold lightning vein.
37. `storage_ring` — pale jade storage ring with a small cloud seal.
38. `storage_belt` — leather storage belt with a small spatial pouch.
