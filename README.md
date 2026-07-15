# Shikaku — Mosaic

A browser-based **Shikaku** (Divide by Box) puzzle, built to play like a real
app on iPhone. Vanilla HTML/CSS/JS — no build step, no dependencies. Open
`index.html` and play.

## How to play

Divide the whole grid into rectangular tiles so that:

- each tile holds exactly **one number**,
- a tile's **area** (its cells) equals its number, and
- tiles never overlap and every cell belongs to one tile.

**Controls:** drag from one corner of a tile to the opposite corner to lay it
(a live preview shows green for valid, red for invalid). Tap a number to preview
its possible tiles. Tap a **1** to place it. Right-click or use **Erase** to
remove a tile. Keyboard: arrows move the cursor, Shift+arrows extend a
selection, Enter places it, Delete removes a tile, `E` toggles erase.

**Hint** highlights the next logically-forced tile; **Check** tells you whether
your progress still matches the unique solution.

## Difficulty — the Mosaic ladder

Each level scales grid size *and* the deduction depth required (graded by the
solver, not by how sparse the board is):

Coaster (5×5) · Backsplash (6×6) · Mosaic (8×8) · Grand Mural (10×10) ·
Cathedral Floor (12×12)

Every puzzle is generated fresh and guaranteed to be **uniquely solvable** and
**logic-solvable** at its difficulty.

## Project layout

```
index.html            page shell + script load order
css/styles.css        all styling (theme-aware, safe-area aware)
js/
  rng.js              seeded PRNG
  board.js            grid model, candidate rectangles, validity checker
  solver.js           constraint propagation + backtracking, grading, hints
  difficulty.js       the Mosaic tier ladder
  generator.js        solver-backed unique-puzzle generator
  storage.js          localStorage (save / stats / settings)
  ui.js               start screen, HUD, toasts, modals
  board-ui.js         grid rendering + pointer/keyboard interaction
  main.js             controller (game state, timer, win flow, SW register)
tests/                headless tests — run with node
scripts/
  validate.js         batch-validate the whole difficulty curve
  serve.js            tiny static dev server for local preview
manifest.json, sw.js  PWA (installable, offline)
icons/                app icons (180 / 192 / 512)
```

## Develop & test

```
node tests/test-board.js
node tests/test-solver.js
node tests/test-generator.js
node scripts/validate.js 40      # generate & verify 40 puzzles per tier

node scripts/serve.js            # preview at http://localhost:5178
```

## Deploy

Static hosting (e.g. Netlify — drag the folder in, or link the GitHub repo).
Bump `CACHE_NAME` in `sw.js` on every deploy so returning players get the
update.

## Install on iPhone

Open the site in **Safari** → Share → **Add to Home Screen**. It then runs
full-screen and works offline.
