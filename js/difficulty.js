/*
 * difficulty.js — the Mosaic difficulty ladder.
 *
 * Each tier scales BOTH the grid size and the deduction depth required to
 * solve it (graded by the solver's technique tiers T1–T4). `maxArea` / `maxDim`
 * shape the generator's random tiling: bigger caps → larger regions → more
 * candidate rectangles per clue → harder deductions. `acceptTiers` is the set
 * of solver difficulty tiers the generator will accept for this level, so the
 * felt difficulty matches the name (see generator.js).
 *
 * Ladder (easiest → hardest), fitting rectangular tiles into a surface:
 *   Coaster · Backsplash · Mosaic · Grand Mural · Cathedral Floor
 */

const TIERS = [
  {
    id: "coaster",
    name: "Coaster",
    blurb: "A tiny 5×5 warm-up",
    rows: 5,
    cols: 5,
    maxArea: 4,
    maxDim: 4,
    acceptTiers: [1, 2],
  },
  {
    id: "backsplash",
    name: "Backsplash",
    blurb: "6×6, a few real deductions",
    rows: 6,
    cols: 6,
    maxArea: 6,
    maxDim: 5,
    acceptTiers: [2],
  },
  {
    id: "mosaic",
    name: "Mosaic",
    blurb: "8×8, the classic size",
    rows: 8,
    cols: 8,
    maxArea: 6,
    maxDim: 6,
    acceptTiers: [2, 3],
  },
  {
    id: "mural",
    name: "Grand Mural",
    blurb: "10×10, deeper chains",
    rows: 10,
    cols: 10,
    maxArea: 8,
    maxDim: 7,
    acceptTiers: [3],
  },
  {
    id: "cathedral",
    name: "Cathedral Floor",
    blurb: "12×12, the full expanse",
    rows: 12,
    cols: 12,
    maxArea: 9,
    maxDim: 8,
    acceptTiers: [3, 4],
  },
];

function tierById(id) {
  return TIERS.find((t) => t.id === id) || null;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { TIERS, tierById };
}
