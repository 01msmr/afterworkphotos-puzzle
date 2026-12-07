# How it works

Status: phases 0–6 of `PLAN.md` are built and pass the bench; the hand code has only been driven with made-up joints, **never on a Quest**. Phase 6 (finale) is built; phase 7 (polish) is built (cardboard normal map, edge colour, per-piece wobble, rate-limited landing sounds, cool fill light) and waits for tuning in the headset;

## Decisions that differ from the first plan (2026-12-05)

| Plan | Built | Why |
|---|---|---|
| 7 / 10 / 14 → 49 / 100 / 196 pieces | **8 / 12 / 16 → 64 / 144 / 256** | Uli's choice. Pieces are a fixed **2.5 cm** (`S`, `board.js`) → 20 / 30 / 40 cm. |
| snap 8 mm / 6° | **4 mm / 3°** | Uli's choice (`SNAP_MM`, `SNAP_DEG`). |
| — | all pieces start face up | Uli's choice (`FLIPPED_SHARE = 0`, and `BOX_BACK_SHARE = 0` for what pours from the box — the plan said half face down); flipping (double tap, right click) stays. |
| grab radius 2 cm | **1 cm** | Uli's choice (`GRAB_R`). |
| One-Euro `beta 0.5` | **`beta 8`** | In metres, 0.5 raises the cutoff by 0.25 Hz at 0.5 m/s — a fast hand would lag. Starting value, tune in the headset (`FILTER`, `hands.js`). |

## Files (`res/puzzle/`)

- **`data.js`** — `photos.json` (videos dropped), `?id=` or the newest photo, `fetchBitmap`, `bitmapTexture`.
- **`cut.js`** — pure numbers. N×N grid; every inner edge is drawn once (three cubic Béziers, after Draradech's jigsaw generator: neck, head, shoulders, a few % of jitter, knob up or down) and walked by both neighbours, one reversed — so they fit whatever the random. A piece is a clockwise polyline around its cell's centre. `mulberry32(seed)`: the cut is new every game, the seed lives only in the save.
- **`piece.js`** — `ExtrudeGeometry` with `bevelOffset = −bevelSize` (the footprint is the cut exactly), depth 1.0 mm + 1.2 mm rounded top = **2.2 mm**. The bottom bevel is *removed* and a flat full-outline cap added (fewer triangles than clamping z). Normals smoothed across facets under 40°, hard at corners. Attributes: `face` (0 front, 1 back, 2 edge), `ppos` (puzzle-plane metres, for the back's pattern). **One `MeshStandardMaterial`**, `onBeforeCompile` picks photo / back / edge per fragment *without branching* (derivatives!): the back is the AWP icon tiled at 2.4 cm, turned 45°, as a faint tone on blue-grey board; the edge is cardboard grey with grain. A tileable fibre normal map is generated at load (`cardboardNormal`) — no file.
- **`board.js`** — pieces and **groups**. A group has one pose (`pos`, `quat`, board frame) and each piece an offset `rel`; a piece's pose is group × rel. Moving, dropping, flipping, merging all act on groups.
  - **Snapping** (`trySnap`, runs when a group *lands*, not while held): for a neighbour `b` outside the group, `a`'s pose must be within **4 mm** and **3°** of "b's pose × (home_a − home_b)", both face up (`up > 0.9`). The dropped group is aligned onto `b`'s; further neighbours are then aligned *onto the merged group* (so a big assembly is not nudged by a small drop). One group = won.
  - **Dropping** (`release` → `settle`): under 3 cm above rest it sinks flat in ~0.15 s (yaw kept; face up/down by the tilt); higher it falls slowly (terminal 0.35 m/s) while levelling out. Rest height = the table, or the top of whatever lies under it within 4 cm (a simple stack, no physics engine). Held groups are clamped so no tilted corner enters the table.
  - **Flip** (`flip`): the group hops 3 cm and turns 180° about its horizontal x axis through its centroid in 0.5 s, then settles.
  - **Picking** (`nearest`): distance from a point to a piece's box in its own frame; the topmost wins a tie.
  - **Glows**: a pool of additive copies of a piece's geometry — hover, snap flash, hint pulse (piece + its target place). **Hints**: 3; a loose piece next to the biggest group.
  - `toSave` / `restore`: each piece's pose and group id.
- **`input2d.js`** — pointer events. A drag starts after 5 px; the wheel (or `R`, two fingers) turns about the pointer; right click or a 480 ms press turns over; `H` hint; `G` (with `?debug`) gathers.
- **`stage.js`**, **`table.js`** — renderer, a small procedural studio as the environment map, hemisphere + one shadow-casting sun, all as children of `root`. The table is a shadow catcher; in 2D and in a virtual room a dark surface and a hairline frame of the finished size are added. Passthrough hides the surface. Also the **calibration** (below).
- **`hands.js`** — see below. **`xr.js`** — the session. **`save.js`** — IndexedDB `awp-puzzle`, one entry per photo id, written 400 ms after every drop/snap, deleted when solved. **`sound.js`** — synthesised clicks (grab, drop, flip, snap, hint, win). **`analyze.js`** — the size suggestion. **`win.js`** — light wave from the last seam, the title card.

## Hands

- **Pinch** is the distance between the *surfaces* of thumb and index tip (centres minus both radii — touching tips are ≈ 1.5 cm apart by centre). Closes below **0.3 cm**, opens above **1.5 cm**, holds between.
- **Grab:** the nearest piece within **1 cm** of the pinch point (the midpoint of the tips); its whole group. The offset `inverse(hand) × group` is kept, so nothing jumps. The pose goes through a One-Euro filter (3 position + 4 quaternion components, one hemisphere). The palm frame (x across, y out of the palm, z along the fingers) comes from wrist + index/pinky/middle metacarpals.
- **Lost tracking** is forgiven for 0.3 s, then the piece is let go.
- **Double tap:** the index tip's surface within 3 mm of a piece, away again beyond 12 mm, and again within 0.4 s → flip. Not while thumb and index are within 3 cm (a pinch is coming).
- **Tablecloth:** both hands pinching into empty space → the root follows their midpoint and turns about the vertical with the line between them.
- Feedback without haptics: hover glow, a dot at each pinch point (white → amber → green when holding), grab/drop/snap sounds. In a virtual room (no real hands) the joints are drawn as spheres.

## The box and the hints (phase 5)

- **`box.js`** (headset only; in 2D the pieces are scattered straight away). 18 × 18 × 6 cm tray of cardboard and a lid **of the same shape** (`tray()` builds both; the lid only larger in x/z by 2·(play + wall), so it fits over the body), the photo on the underside of its floor — turned over and put on, the photo is the top, the picture to puzzle by. Built in `xr.js` after the first calibration, **only on a fresh game** (`board.touched` false: nothing grabbed, nothing restored), 16 cm in front of the building area. `pack()` lays the pieces in layers inside (`group.boxed = true`: not pickable, not snappable, not hinted, not counted as something to land on); they ride with the box. Saving is suspended while the box is full (`persist` in `main.js`) — a half-unpacked box has no state worth keeping.
  - Box and lid are *things* for the hands (`pos, quat, grab, hold, release`), picked by the same pinch as a piece: whichever is nearest within 1 cm. Both are kept out of the table. **Lid:** grab it and it is off; let go within 3.5 cm sideways of the top, roughly level and **turned over** (photo up), and it eases back on (0.12 s); elsewhere it falls and lies on the table as it is (open side up or turned over) and stays graspable. **Box:** released, it falls and rights itself.
  - **Pouring:** box held, lid off, tilted past a **fill-dependent angle** (`pourDeg`: 75° when full — pieces already slide out then — rising linearly to 105° when nearly empty) → 45 pieces a second (faster, up to 120, the further past) leave from the lowest top edge, with the box's own velocity plus 0.25–0.85 m/s outwards and a random yaw/tilt; `board.spill` = ballistic (g = 9.81, no air), they land and settle like dropped pieces. Only what lies still counts for stacking. **Heaps:** at most 2 pieces flat on each other (cap 1 below; 8 % of the pieces may be the third); a piece that would land higher hops off sideways (up to 8 times). 55 % of the pieces landing on another lean 7–14° against it (not z-vertical; the settle target is the tilt, `_clampTable` raises the rest height if a corner holds it). After the last piece `board.touched` is true.
- **No wrist menu any more** (`menu.js` is gone): everything is offered and chosen on the box's lid — see *Settings on the box and the lid*. Hint (with the count left, dim when none allowed) is a small pill button in the caption band, End (leaves the session) a small dark round button with a stop square in START's place: **START shows while no game runs (box full, or a game finished), the stop button while one does** (`Box.running`: box emptied and not won); START begins a game; the piece count is chosen in the header.
- **Hints** (`board.hint`, built in phase 2): three a game; a loose piece next to the biggest group and its place pulse for 3 s.

## Hands on the table (`sweep.js`)

Five fingertips within 1.2 cm of the table (hysteresis 2 cm), not pinching, tell two postures apart by the palm (middle metacarpal surface): **ring** (palm > 3 cm up, fingers only) or **flat** (palm < 1.5 cm, hysteresis 2.2 cm). Inside = convex outline of the fingertips (flat hand: plus the index/pinky knuckles), 5 mm margin.
- **Dial:** a ring while the *other* hand holds something: the fingers' turn about their centre turns the held group about the vertical through the pinch point (`grab.yaw` in `hands.js`).
- **Carry:** a ring with nothing held in the other hand takes the groups inside it when the posture begins, moves them with the hand's centre, they sink onto whatever lies below (`restFor`); lifting the fingers settles them (and may click).
- **Spread:** a flat hand moving faster than 1 cm/s pushes single pieces inside its outline apart where they overlap (< 0.88·S; the upper one moves, 1.5× the hand's step, at least 0.4 mm/frame) and they settle: heaps become scatters. Outside the outline nothing moves.

## The finale (`win.js`, `letters.js`, phase 6)

`board.onWin` → `main.js won()`: `winWave` (each piece flashes, from the last seam outwards), `saveBest` (fastest time per photo *and* size, IndexedDB key `best:<id>` in the same store; `record` = first time or faster), `createFinale`, the summary card below the picture — **only what the letters don't say**: the time (gold for a record), the date, the fastest times for 64/144/256 with this size highlighted; a record also gets a gold rim. In 2D the camera glides so the picture with its arcs and the record line stay above the DOM card (`fitCamera(false)`, `camGoal`), in the headset the card hangs below the standing picture. Title/place are *not* repeated in it.
1. **Seams close (1 s):** one plane with the photo lies 0.3 mm above the pieces; its fragment shader reveals it as a disc growing from the last seam (`uC`, `uR`, soft edge 5 cm). Then the pieces are hidden and the cream frame (1.2 cm) appears.
2. **Letters:** real 3D capitals (`letters.js`; outlines of Inter Bold in `font.json`, 25 kB, made by `scripts/font2json.py` — AWP's three build has no font loader, so `ShapePath` → `ExtrudeGeometry`: depth = **a third of the standard width (an H's)** for every letter alike — 0.3 em-ish, bevelled — one cached geometry per character, one gold material per letter). Everything in capitals (`headlines`), nothing cut off. **Title** (= the photo's description) on an arc over the top edge (baseline radius 0.74·size, em 0.13·size); **up to 42 characters one arc** (it shrinks its letters before wrapping further than ≈ 130°), **above 42 two lines on two concentric arcs** (first line outside, em 0.105·size). Every letter's origin is the middle of its own solid: it **zooms from 1/10 to full size and turns once about its z axis** (the flat glyph's normal) at the same time, 0.35 s; each letter starts when the one before has run **1/6** of its time (they overlap by 5/6). When the last has landed the title **glows** (smoothly up, then breathing) and the **place** appears at once, unanimated, as a straight line of gold letters above the frame.
3. **Rise (1.5 s, headset only):** the picture (scaled to 70 cm wide; letters and frame go with it) lifts 12 cm, stands up and ends 1 m in front of the player at eye height, facing them, upright. `infoCard` (time large, pieces · date, the three fastest times, the current size gold) hangs below. In 2D the picture and its letters stay on the table.
4. **A new record** does it harder: a stronger, faster glow, the frame glows (pulsing), a fountain of gold sparks (≤ 360 points, additive, 3.5 s) rises from the picture's edges, a third line "Neue Bestzeit!" (letters on a huge arc = straight) appears beneath the frame, the win chord plays twice.
5. **Depth/parallax: not built** — needs depth maps from AWP's ingest (a change in the AWP repo, to agree with Uli).

## Calibration (`table.js`, `xr.js`)

A flat hand, **palm down** (normal·up < −0.8; `?flip` in the URL turns the normal over if the chirality turns out opposite on the Quest), the palm and the four fingers (not the wrist, not the thumb: they lift) within **2 cm** in height, still (≤ 1.2 cm drift) for **1 s** → table height = the lowest joint surface (y − radius) minus **PAD** (default 0.33 cm, `?pad=<cm>` in the URL to tune: the Quest's hand tracking floated 2–3 cm above the real table); the board's origin goes to the palm, its −z (the picture's top) to the fingers' direction. A ring around the hand shows progress. The board stays hidden until then. Afterwards, **both** hands flat for a second lay the table again. 

## XR session

Quit (the round stop button on the lid) ends the puzzle, not the session: a fresh game packed in the box (`startGame(N, undefined, { boxed: true })`); the session ends with the page's XR button. `immersive-ar` is asked for twice before the virtual room (the first entry on a Quest was seen to land in an empty black room).

`immersive-ar` with `hand-tracking` required, `local-floor` optional; if refused, `immersive-vr` and a virtual room. Framebuffer scale 1.3, foveation 0.3 (AWP's findings). 2D overlay is hidden while presenting.

## To verify in the headset

1. **Palm chirality** (`palmFrame`): the normal's sign for left vs right hand is derived from geometry, tested with made-up hands, not with a Quest. If the calibration never starts, or starts with the palm up, flip `sign` there.
2. Whether **0.3 cm** surface distance is reliably reached; else raise `PINCH_ON`.
3. Filter feel (`FILTER`): lag when moving fast vs. jitter when holding still.
4. Cost of 256 meshes + a 2048 shadow map on the Quest (draw calls ≈ 2 × pieces); if too heavy: shadow map 1024, or no shadows from pieces on pieces.
5. Does three's `renderer.xr.getHand()` deliver `joints` in world space with the hands at scene level (assumed).
6. The box and the lid buttons by hand: are 75° (full) … 105° (empty) the right tips for the pour, is 45 pieces a second the right stream, does touching the plane feel right as the press — and does a finger resting on the panel's plane press by accident.

## The bench (`tests/puzzle.html`)

Boot, modules served with `?v=`, data picking, cut (area, shared edges, determinism), piece geometry, all-home = won, snap tolerances (7/9 mm, 5/7°, face down never), chained snapping, held vs landed, dropping (flat, slow fall, stacking, table clamp), flip, scatter, hints, save round-trip, size suggestion for three reference photos, hands (pinch hysteresis, grab offset, empty pinch, nearest/topmost, double tap, lost tracking, tablecloth, One-Euro, palm normal), calibration (flat / bent / palm up / moving / two hands), the box (packed, carried, lid off/on, pour thresholds, lid on pours nothing, righting, spilled pieces stack, which thing a pinch takes), the menu (opens/closes, never from a pinch or palm-down, press once, beside/behind), the finale (seal, hidden pieces, rise in front of the player, letters on one or two arcs, their zoom-and-turn, records: sparks/glow/extra line), best times per photo and size, hands on the table (dial, ring carry, ring does not spread, flat hand spreads and does not carry), lid shape, fill-dependent pour, heap cap and leaning. Add a line with every behaviour change.

## Size suggestion

128 px grey; mean Sobel magnitude (`edge`) and the share of 8 px tiles with σ < 6 grey levels (`quiet`); `score = edge × (1 − quiet)`. Thresholds = thirds of the 438 photos on 2026-12-05: below 0.077 → 8, below 0.137 → 12, else 16.

## Languages (`i18n.js`)

German and English. `?lang=` wins, else the last choice (`localStorage` `awp-puzzle-lang`), else the browser's language (`de…` → German, otherwise English). Static text in `index.html` carries `data-i18n` / `data-i18n-title` / `data-i18n-aria` (German is the fallback inside the HTML); everything else asks `t(key)` — the DOM card, the size cards ("Vorschlag"/"Suggested"), the XR button, the wrist menu (labels are built per frame, so they follow at once), the calibration prompt, the headset summary card, the record line, `dateText` (`de-DE` / `en-GB`). A "EN/DE" button sits in the start card and the HUD; switching re-renders what is on screen. Photo titles and places come from AWP's data (English descriptions) and are not translated. New text → a key in both languages; the bench checks both tables have the same keys.

## Settings on the box and the lid (`settings.js`)

`createSettings` is the one list (piece count, START, language, sound): key, label key (i18n), options, `get`, `set` — a new setting is one more entry. **All settings are printed on the lid's picture side** like the lettering of a real puzzle box (teal print, photo in a thin frame line): header band above the picture (piece count + jigsaw-piece icon), caption band below (hint, language, sound — dual options are **one button that flips**: the speaker icon with waves / slashed, the language code; no extra on/off), and **START as white text in a flat red disc, 75 % opaque, in the middle of the lid** (it lights up when pressed). The lid always comes to rest picture up. The others are printed smaller (0.46 ×), lighter and dim grey, only a hover lifts them. The chosen option is **real gold 3D letters standing on the print** (`lineText`, same depth rule, casting shadows), straight and **unanimated**; the others are printed flat. The maker's name **"Afterwork Puzzles"** (`BRAND` in `box.js`, not translated; set in a humanist sans like a real puzzle box's — Carlito Bold, subset in `brand.woff`, OFL text in `brand-OFL.txt`, loaded with `FontFace`; the print is drawn again when it has arrived) is printed up the lid's left margin and large with a gold piece icon on the lid's front wall; `drawPiece` draws the classic jigsaw piece (round-headed knobs out on top and right, notches in at the bottom and left). The box walls carry no settings; the 2D start card has the rest. A fingertip surface touching a slot (after 0.8 cm away; pinching hands don't) chooses it (`createPoker`). **The piece count is only chosen; a new game begins with START (headset: the pieces **fall from 40 cm above the table**, `board.scatter(0.4)` — ballistic, then landing and settling as ever; the box stays, empty, lid on) or by pouring the box out yourself** (`Box.onPourStart`: when the pour begins with another count chosen, the pieces are exchanged in the hand, `reset(board, true)`). Sound is a mute flag in `sound.js` (`localStorage` `awp-puzzle-sound`).

## Polish (phase 7)

- **Per-piece wobble:** each piece has a fixed `wob` matrix (seeded from the game's seed): ±0.1 mm in height, ±0.4° about its own axis. It is applied only to the displayed mesh (`board._apply`), never to `rel`/`wpos`, so snapping, grabbing and the cut stay exact.
- **Light:** hemisphere + the sun (the only shadow) + a cool fill from the other side without shadow (`stage.js`), so shaded edges stay readable.
- **Sound:** every sound is synthesised (`sound.js`); landing sounds are rate-limited to one per 45 ms so the rain from START is a patter, not a burst.

## Photo choice (2D) and lid layout

- `catalog.js`: filter state over `photos.json` (years range, places), `list()`, `yearCounts()`, `onChange`.
- `browse2d.js`: DOM overlay `#browse` — dual-grip year bar with histogram, map (`placemap.js`, `map.json` from `scripts/make_map.py`) plus dropdown for places, grid of rendered box cards.
- `boxart.js` (shared print: brand title top, gold piece symbol, photo, frame) and `boxcard.js` (small WebGL renderer, picture side facing the viewer); `main.js` `usePhoto`/`pick` switch the puzzle photo.
- Lid layout: on top the 3 × 3 box sign + brand name + piece symbol centred together, the photo, the piece count (64/144/256) stacked at its left edge (`vertical` ChoicePanel), hint/language/sound as round buttons at its right (`round` ChoicePanel), the photo's own AWP title printed under the photo (`photoTitle`, also on the choice cards), START disc centred, quit circle beside it (START only when not running, quit only when running).
- Headset: `wall.js` — a wall in the air (0.92 × 0.62 m, 0.65 m ahead of the head, leaning back 10°, bottom above the table), opened/closed by the invisible `browse` button over the printed title on the lid (`app.chooseInXR`). Left: map (pins toggle places, "all places" pill) and the year bar with two grips; right: a grid of three rows of rendered boxes (`boxcard.js`) that scrolls sideways, a pool of 18 meshes keyed by item index, pictures made lazily (LRU 90), clipped to the grid by two clipping planes. Touch = fingertip surface on the plane (like the lid); a sideways drag scrolls (swing, rubber band), a tap chooses (more than 1 cm of movement is no tap); while a game runs the first tap only asks (`confirmPick`). The current puzzle's box is marked gold; the wall opens scrolled to it. The sign on the lid (3 × 3 boxes, the middle one lying) is printed by `boxart.js`.
- To verify in the headset: reach and fatigue of the wall, hover distance, scroll feel, legibility of the map pins.

## Titles, themes, placeholder box

- The photo's own title is AWP's `desc` (English), in German `desc_de` (both in AWP's `photos.json`, made once per photo by its ingest — nothing is translated here); `photoTitle(photo)` (boxart.js) returns the one for the game's language with a capital first letter. It is printed under the picture on the lid (normal weight, as large as fits ≤ 22 % of the title band, down to 10 % — every German and English title fits without cutting), reprinted on a language change. The choice cards carry no title (unreadable at that size, and no language-dependent cache).
- Lid, left to right: piece count (left column), the picture, hint/language/sound as small round buttons (right column, centred on the picture); START/stop sits in the right column level with the title. The title "Afterwork Puzzles" is as wide as the picture; the 3 × 3 box sign (title button) is centred over the left column, the gold piece (turned in space, a thin edge) over the right one.
- Before a puzzle is chosen (`app.chosen === false`, i.e. no `?id=` — then `Box.chosen` is false) the picture's place shows the 3 × 3 grid of boxes at picture size; tapping it opens the wall (`browsePic`), START is hidden until a puzzle is chosen.
- Wall filters: years (grips), places (map pins, dropdown list "Places") and themes (dropdown "Theme"). A dropdown opens a list over the grid (columns, tap toggles, "Done" closes). Themes (`catalog.themes`) are the 24 commonest words of the titles (plural folded: "railings" → "railing", filler words dropped), shown in German through `themeLabel` (i18n.js); a photo matches when its title contains any chosen theme.
- Without a choice the placeholder grid's lower right box is a shuffle icon (Font Awesome Free "shuffle" path, `drawShuffle`, CC BY 4.0; ghost panel `random` → `app.randomPick`: any photo but the current one); a tap on the picture (the middle box, standing like the others, with a Font Awesome open folder on its front, `drawIconOn`, is the choice icon; it and the shuffle box are bright, the other seven dimmed) opens the wall (`browsePic`, enabled while `Box.asking` = nothing chosen or a game won). START is hidden/disabled until `chosen`, and the box will not pour without a choice. After a win START stays in place; the quit disc only shows while running.
- Pull-a-box-out-of-the-wall: pinching a tile on the wall (`GRAB_ON` 8 mm, released at `GRAB_OFF` 2 cm, reach 5 cm) pulls a ghost of the box (the tile dims to 25 %); pulled `PULL` 12 cm off the plane and below `LOW` 22 cm (table height) it counts as dropped on the table (ghost turns gold) and releasing there chooses the photo (`onPick`, with the usual confirm while a game runs). Thresholds are guesses — to verify in the headset.

## Hands: changes after the first Quest test

- **Grab:** a piece is taken only within **8 mm of its middle** (`PIECE_GRAB_R`, `Board.nearest(pt, max, centre)`), the box/lid within 1 cm of the surface. The pinch point is noted as the gap falls under 1.5 cm (`ONSET`) and that is what is aimed at; while the gap is under 7 mm (`FIRM`) the held pose is remembered and a **release puts the piece back to its last firm pose** (opening the fingers does not push it).
- **Table:** first laid by one flat palm (1 s); later both flat hands for 1 s only **correct the height** (> 5 mm off), the box and pieces stay. Height = median over the hold of the 20 % quantile of the finger/palm joint surfaces, minus `PAD` 0.33 cm.
- **After a win** the box comes home (`Box.home`, in front of the player, lid on) when the animation is over: START / another puzzle (the middle box) / random (the shuffle box) can be reached.
- **Quit** asks: the stop disc turns red with a tick for 4 s, a second press ends the puzzle. The title and the 3 × 3 sign in front of it are one larger hit area.
- The win's texts are all gold (dark outline), no panels.
- **The win's picture in the headset** floats 1 m ahead at eye height but never lets its summary (1.1 widths below its middle) sink below 12 cm over the table: with low eyes (seated) it gets smaller (down to 30 cm wide) and then higher.
