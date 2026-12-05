# CLAUDE.md — afterworkphotos-puzzle

A tabletop jigsaw from AWP photos. Primary target: **Meta Quest, mixed reality, hand tracking only**; 2D (mouse/touch) is the fallback. Lives at `https://afterworkphotos.com/puzzle/` — same origin as AWP, no CORS. `PLAN.md` is the plan and the phases; **how everything works is `docs/details.md` — read the relevant section before changing a module, and update it after any change in behaviour.**

## Rules

- **No build step, no framework, no CDN.** ES modules + import map in `index.html`. three.js is AWP's: `/res/vendor/three.module.js` (r180) — never copied here.
- **Versions come from the one constant `V` in `index.html`.** Modules import bare names (`from 'puzzle/cut'`); the map turns them into `/puzzle/res/puzzle/cut.js?v=…`. Never write a `?v=` into a module; a new module goes into the `modules` list beside `V`. The pre-commit hook counts the patch up whenever `index.html` or a module is staged (once per clone: `git config core.hooksPath scripts/hooks`). The server sends no cache headers.
- **Function first, then design.** KISS / YAGNI: no options, no abstractions on stock.
- **Textures like AWP:** `fetch` → `createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })`, `flipY` off, `repeat.y = -1, offset.y = 1`, `close()` the bitmap with the texture (`data.js`).
- **One material for all pieces**, one draw call per piece (the headset pays per call). A new look goes into the shader in `piece.js`, not into a second material.
- **Units are metres, y is up, the table is y = 0 in the board's frame** (`stage.root`). Everything that moves is a *group* (`board.js`); pieces only follow.
- Hands are read from anything shaped like three's `XRHand` (`.joints[name] = {position, jointRadius}`), so the bench can drive them with made-up joints.

## Checking a change

```sh
cd ../afterworkphotos && ln -s ../afterworkphotos-puzzle puzzle   # once; puzzle/ is in AWP's .gitignore
python3 -m http.server 8765 --bind 0.0.0.0                        # in the AWP checkout
```

- **`http://127.0.0.1:8765/puzzle/tests/puzzle.html`** — the bench: every line ok before a push; **add a line when a behaviour changes.** (Headless: Playwright with `--use-angle=swiftshader`; the page sets `window.__done` and `window.__results`.)
- `http://127.0.0.1:8765/puzzle/?id=<awp-id>&debug` — `G` puts every piece on its spot.
- Quest in the LAN: WebXR needs HTTPS → a tunnel, or `adb reverse tcp:8765 tcp:8765` and `http://localhost:8765/puzzle/`.
- **What the bench cannot judge:** how it feels in the headset — pinch thresholds, filter lag, the palm's chirality, fill rate, shadow cost. Those are listed in `docs/details.md` under *To verify in the headset*.
