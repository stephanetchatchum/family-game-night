# Art requests

Everything the site needs from you, in priority order. Until a file exists, the site
shows a simple placeholder, so nothing is blocked and you can deliver pieces one by one.

**Style:** "Village at dusk" with a playful edge. Warm evening colours (plum, ember
orange, sun yellow, deep purple), friendly rounded shapes, and bright chunky details.
Cameroon touches stay small: the palaver tree, a hint of Ndop cloth pattern, a Toghu
outfit option. Nothing should look like a flag or a poster.

## How to deliver a file

1. Export it with the exact name and size below.
2. Put it in `client/public/art/<folder>/` (create the folder if needed).
3. Open `client/src/art/manifest.ts` and replace that slot's `null` with the path (each
   slot has an example comment showing the format).
4. Reload the page. If the art is in the wrong place or the wrong size, tell me and I
   can adjust the layout instead of you redoing the art.

Add every third-party asset (CC0 packs and so on) to `CREDITS.md`.

## Size budget (cheap phones, expensive data)

| What                      | Budget                                                                |
| ------------------------- | --------------------------------------------------------------------- |
| Landing page, everything  | **≤ 400 KB** (code is ~70 KB; scene art ≤ 250 KB)                     |
| Lobby, first view         | **≤ 1 MB** including all characters on screen                         |
| One character, all layers | **≤ 120 KB** (most layer files are shared between cousins and cached) |
| One short sound           | **≤ 20 KB**                                                           |

Tips: export WebP at quality 75–80. Run PNGs and WebPs through squoosh.app before
delivering. SVG is great for flat-colour art with few shapes; run it through
svgomg first.

---

## 1. Scenes (do these first: they change the look the most)

| File                       | Size (px)   | Format                 | Max file size | What it is                                                                                                                                                                                                                               |
| -------------------------- | ----------- | ---------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scenes/landing-wide.webp` | 1920 × 1080 | WebP (no transparency) | 150 KB        | Village at dusk: palaver tree, a few huts, warm sky. Shown on laptops and landscape phones, cropped to fill the left side. **Keep the important part in the centre 60%.**                                                                |
| `scenes/landing-tall.webp` | 1080 × 720  | WebP                   | 100 KB        | Same scene cropped for phones in portrait. Shown as a band across the top third of the screen.                                                                                                                                           |
| `scenes/lobby-wide.webp`   | 1920 × 1200 | WebP                   | 160 KB        | The fire circle under the palaver tree, at night. **Leave the middle and bottom 60% fairly plain** (open ground): characters sit there in an oval around the fire, at about 50% across and 60% down. The tree canopy goes along the top. |
| `scenes/lobby-tall.webp`   | 1080 × 1400 | WebP                   | 140 KB        | Same, cropped for phones in portrait.                                                                                                                                                                                                    |

Don't paint the fire or any people into the scenes: they're separate so they can move.

## 2. Characters (the biggest piece of work)

### How the system works

Each cousin's character is built from **stacked layers**: body, then outfit, then hair,
then accessory. Every layer is a **sprite sheet** with the same grid, so the layers line
up exactly.

Most layers are drawn in **greyscale**, and the code paints colour onto them:

- **White** becomes the chosen colour.
- **Mid-grey** becomes a shaded version of that colour.
- **Near-black** stays as outlines.

So you draw each hair style **once**, and it works in every hair colour. The same goes
for skin tones and clothing colours. Accessories with fixed colours (like glasses) are
drawn in full colour instead.

### Sprite sheet format (every character layer uses this exact layout)

- **Frame:** 96 × 128 px. The character's feet touch the bottom-centre of the frame,
  with about 4 px of space below. The character faces **right**; the code mirrors it
  for left.
- **Sheet:** 8 columns × 5 rows = **768 × 640 px**, transparent background, **WebP with
  transparency** (PNG is fine as your source file).
- **Rows** are animations and **columns** are frames, left to right. Leave unused cells
  empty.

| Row | Animation   | Frames | Speed  | Loops                    | Notes                                              |
| --- | ----------- | ------ | ------ | ------------------------ | -------------------------------------------------- |
| 0   | `idle`      | 4      | 6 fps  | yes                      | Gentle breathing or bob, sitting by the fire       |
| 1   | `walk`      | 8      | 12 fps | yes                      | Walk cycle, facing right                           |
| 2   | `wave`      | 6      | 10 fps | yes                      | Hello wave (plays when someone arrives)            |
| 3   | `arrive`    | 6      | 10 fps | no, holds the last frame | Hop or settle into the seat; ends in the idle pose |
| 4   | `celebrate` | 8      | 12 fps | yes                      | Arms up, small jump (winning, pressing Ready)      |

Displayed size: about 55–75 px tall on phones and up to about 90 px on laptops, so
**keep shapes bold and readable small**. Avoid thin lines and tiny details.

### Character files, starter set

The option IDs (in **bold**) must match `shared/src/character.ts` exactly. To add a new
option later, add a line there and deliver its file.

| File                                 | Tint               | Notes                                                                                                                                            |
| ------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `character/body.webp`                | skin               | Body, head, face (eyes and smile as dark outlines), neutral underclothes. **Required first:** sprite art only switches on once this file exists. |
| `character/hair-short.webp`          | hair               | **short**                                                                                                                                        |
| `character/hair-afro.webp`           | hair               | **afro**                                                                                                                                         |
| `character/hair-braids.webp`         | hair               | **braids**                                                                                                                                       |
| `character/hair-locs.webp`           | hair               | **locs**                                                                                                                                         |
| `character/hair-bun.webp`            | hair               | **bun**                                                                                                                                          |
| _(none needed)_                      |                    | **bald** has no hair file                                                                                                                        |
| `character/outfit-tee.webp`          | outfit             | **tee**                                                                                                                                          |
| `character/outfit-hoodie.webp`       | outfit             | **hoodie**                                                                                                                                       |
| `character/outfit-dress.webp`        | outfit             | **dress**                                                                                                                                        |
| `character/outfit-toghu.webp`        | outfit             | **toghu**: base of the top                                                                                                                       |
| `character/outfit-toghu-accent.webp` | accent             | The embroidery and trim only, so it takes the second colour                                                                                      |
| `character/acc-glasses.webp`         | none (full colour) | **glasses**                                                                                                                                      |
| `character/acc-cap.webp`             | outfit             | **cap**                                                                                                                                          |
| `character/acc-headwrap.webp`        | accent             | **headwrap**                                                                                                                                     |
| `character/acc-headphones.webp`      | none               | **headphones**                                                                                                                                   |
| `character/acc-earrings.webp`        | none               | **earrings**                                                                                                                                     |

Any outfit can optionally have a `-accent` file for trim in the second colour.

**Target:** 15–25 KB per sheet. A cousin wears at most about 5 layers, so about
100 KB per character, and layers are shared by everyone who picked the same option.

## 3. Fire and effects

| File           | Size                                              | Format                 | Max   | Notes                                                                                          |
| -------------- | ------------------------------------------------- | ---------------------- | ----- | ---------------------------------------------------------------------------------------------- |
| `fx/fire.webp` | 8 frames of 128 × 160 in **one row** = 1024 × 160 | WebP with transparency | 30 KB | Looping campfire with logs; flames point up. The warm glow is done in code, so don't paint it. |

## 4. Interface

| File                                       | Size            | Format        | Max           | Notes                                                                                           |
| ------------------------------------------ | --------------- | ------------- | ------------- | ----------------------------------------------------------------------------------------------- |
| `ui/logo.svg`                              | about 600 × 300 | SVG (or WebP) | 15 KB         | "Big Mammy's Game Night" wordmark. Must read well on dark purple.                               |
| `icons/icon-192.png`, `icons/icon-512.png` | 192², 512²      | PNG           | 20 KB / 60 KB | Home-screen icon. Keep the important part inside the centre 80% (Android crops it to a circle). |
| `icons/apple-touch-icon.png`               | 180²            | PNG           | 20 KB         | iPhone home-screen icon, no transparency                                                        |

## 5. Sounds (optional, can wait)

**MP3, mono, 64–96 kbps** (plays everywhere, including iPhone).

| File                | Length                   | Max   | Notes                                                |
| ------------------- | ------------------------ | ----- | ---------------------------------------------------- |
| `sfx/tap.mp3`       | < 0.2 s                  | 5 KB  | Soft button press                                    |
| `sfx/join.mp3`      | < 1 s                    | 15 KB | Friendly chime when a cousin arrives                 |
| `sfx/ready.mp3`     | < 1 s                    | 15 KB | Ready                                                |
| `sfx/celebrate.mp3` | 1–2 s                    | 25 KB | Win or celebration                                   |
| `sfx/fire-loop.mp3` | 8–15 s, loops seamlessly | 80 KB | Quiet crackle under the lobby. Off in Low data mode. |

## 6. Cochon Tapé

Until these exist the game uses simple shapes and emoji. Put files in `client/public/art/cochon/`.

| File                     | Size (px)            | Format             | Max file size | What it is                                                                                           |
| ------------------------ | -------------------- | ------------------ | ------------- | ---------------------------------------------------------------------------------------------------- |
| `card-back.webp`         | 240 × 336            | WebP               | 25 KB         | Card back for both card games (Ndop-pattern hint, rounded corners, transparent outside)              |
| `table-felt.webp`        | 1600 × 1000          | WebP               | 120 KB        | Table surface (dark green or woven mat), tiles or stretches without obvious seams                    |
| `hide-burst.webp`        | 512 × 512            | WebP (transparent) | 40 KB         | The "Someone hid!" flash behind the banner (cartoon dust cloud / starburst)                          |
| `cochon-stamp.webp`      | 600 × 300            | WebP (transparent) | 40 KB         | A friendly rubber-stamp "COCHON!" with a smiling pig. Never mean                                     |
| `cochon-tape-stamp.webp` | 800 × 360            | WebP (transparent) | 50 KB         | The final "COCHON TAPÉ!" stamp, a bit grander (a medal ribbon feel: "Bravest Cochon")                |
| `village-map.webp`       | 2000 × 1200 (5:3)    | WebP               | 200 KB        | Top-down village for the chase: paths, ground, small fences. **No huts or trees** (drawn separately) |
| `hut.webp`               | 256 × 256            | WebP (transparent) | 25 KB         | One hut seen from above at a slight angle                                                            |
| `hut-safe.webp`          | 256 × 256            | WebP (transparent) | 25 KB         | The same hut with a glow / flag marking it safe                                                      |
| `tree.webp`              | 256 × 256            | WebP (transparent) | 20 KB         | A tree or bush from above (2–3 variants welcome: `tree-2.webp`…)                                     |
| `runner-sheet.webp`      | 6 frames × 128 × 128 | WebP sprite strip  | 40 KB         | Optional: a pig-ears hat or tail overlay worn by the runner over their own character                 |
| `bonk-items.webp`        | 5 × 96 × 96          | WebP sprite strip  | 25 KB         | Pillow, banana leaf, rubber chicken, sock, balloon (in that order)                                   |

Sounds (in `client/public/sounds/`, each ≤ 20 KB, OGG and MP3):

| File             | What it is                                                     |
| ---------------- | -------------------------------------------------------------- |
| `pass.ogg`       | A soft card slide                                              |
| `hide-alarm.ogg` | The race alarm: short, urgent, funny (a whistle or a "huuup!") |
| `stamp.ogg`      | A rubber-stamp "thunk" plus a little oink                      |
| `bonk.ogg`       | A pillow "poff" / squeaky chicken                              |
| `safe-cheer.ogg` | A short crowd cheer for reaching the hut                       |

Later, in 3D: the same village, huts and trees as low-poly models (glTF, ≤ 300 KB each), sharing the Hide and Seek village.

## 7. Later (Phase 3: 3D Hide and Seek and the Werewolf village)

Not needed yet, but plan your character design so it can become 3D. The 3D characters
use the **same option IDs and the same animation names**, so a cousin's saved look
carries over.

- `models/character-base.glb`, glTF binary, **≤ 2,000 triangles** total for body plus
  the most complex hair, outfit and accessory combination. One skeleton.
- **Mesh names** match the option IDs: `Hair_afro`, `Outfit_toghu`, `Acc_glasses`, and
  so on. The code shows only the chosen ones.
- **Material names** for tinting: `Skin`, `Hair`, `Outfit`, `OutfitAccent`. Use plain
  colours or one small shared texture (512 × 512, WebP or KTX2).
- **Animation clips:** `idle`, `walk`, `wave`, `arrive`, `celebrate`, plus `run`, `sit`,
  `knocked_out` (Werewolf; cartoonish, no gore) and `transform` (Werewolf, later).
- **File size:** ≤ 1 MB for the whole character file.
- Scene budget: **≤ 50,000 triangles** for the whole map.

The full 3D list (huts, palaver tree, props, map) comes with Phase 3.
