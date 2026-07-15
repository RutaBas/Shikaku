/*
 * generator.js — build Shikaku puzzles that are UNIQUELY solvable and land in
 * an accepted difficulty band, using the solver to guarantee both.
 *
 * Strategy:
 *   1. Randomly tile the whole grid into rectangles (this is the solution).
 *   2. Drop one clue = the rectangle's area into a random cell of each.
 *   3. Keep the puzzle only if the solver finds it uniquely solvable AND its
 *      graded difficulty tier is in the level's acceptTiers.
 *
 * The tiling in step 1 always succeeds without backtracking: we always fill the
 * top-left-most empty cell with a rectangle anchored there, so it can only grow
 * right/down into empty space and never strands a gap.
 */

if (typeof module !== "undefined") {
  Object.assign(global, require("./board.js"));
  Object.assign(global, require("./solver.js"));
  Object.assign(global, require("./rng.js"));
}

/*
 * randomTiling — partition a rows×cols grid into rectangles. `maxArea` caps a
 * region's cell count; `maxDim` caps its width/height (so we don't get long
 * 1×N strips on big boards). Returns { owner, regions:[{ id, rect, area }] }.
 */
function randomTiling(rng, rows, cols, maxArea, maxDim) {
  const owner = createOwnerGrid(rows, cols);
  const regions = [];
  let id = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (owner[r][c] !== UNASSIGNED) continue;

      // Feasible (w, h) rectangles anchored at (r,c) over empty cells only.
      let maxW = 0;
      while (c + maxW < cols && owner[r][c + maxW] === UNASSIGNED) maxW++;
      if (maxDim) maxW = Math.min(maxW, maxDim);

      const options = [];
      for (let w = 1; w <= maxW; w++) {
        let h = 0;
        grow: while (r + h < rows) {
          for (let cc = c; cc < c + w; cc++) {
            if (owner[r + h][cc] !== UNASSIGNED) break grow;
          }
          h++;
          if (maxDim && h >= maxDim) break;
        }
        for (let hh = 1; hh <= h; hh++) {
          if (!maxArea || w * hh <= maxArea) options.push({ w, h: hh });
        }
      }

      // options always contains at least {w:1,h:1}.
      const choice = options[Math.floor(rng() * options.length)];
      const rect = { r, c, w: choice.w, h: choice.h };
      paintRegion(owner, id, rect);
      regions.push({ id, rect, area: choice.w * choice.h });
      id++;
    }
  }
  return { owner, regions };
}

/** Place one clue (= area) in a random cell of each region. */
function placeClues(rng, regions) {
  return regions.map((reg) => {
    const { r, c, w, h } = reg.rect;
    return {
      r: r + Math.floor(rng() * h),
      c: c + Math.floor(rng() * w),
      n: reg.area,
    };
  });
}

/*
 * generatePuzzle(config, rng, opts) — returns
 *   { puzzle, solution, tier, attempts }  on success, or null if it couldn't
 * hit an accepted tier within opts.maxAttempts (default 600). config is a
 * difficulty-ladder entry (rows, cols, maxArea, maxDim, acceptTiers).
 */
function generatePuzzle(config, rng, opts = {}) {
  const maxAttempts = opts.maxAttempts || 600;
  const accept = config.acceptTiers || [config.tier];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const { owner, regions } = randomTiling(
      rng,
      config.rows,
      config.cols,
      config.maxArea,
      config.maxDim
    );
    const clues = placeClues(rng, regions);
    const puzzle = { rows: config.rows, cols: config.cols, clues };

    if (!hasUniqueSolution(puzzle)) continue;
    const tier = gradeTier(puzzle);
    if (!accept.includes(tier)) continue;

    return { puzzle, solution: owner, tier, attempts: attempt };
  }
  return null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { randomTiling, placeClues, generatePuzzle };
}
