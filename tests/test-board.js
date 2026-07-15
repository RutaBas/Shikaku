/*
 * test-board.js — headless tests for the grid model:
 *   • candidate-rectangle enumeration (KEY VERIFICATION POINT 1)
 *   • the validity checker + drag placement rules (KEY VERIFICATION POINT 2)
 * Run with:  node tests/test-board.js
 */

const { makeRunner } = require("./assert.js");
const {
  UNASSIGNED,
  candidateRects,
  factorPairs,
  createOwnerGrid,
  checkPartition,
  validateRegionPlacement,
  rectInBounds,
  rectContainsCell,
} = require("../js/board.js");

const t = makeRunner("board");

/** Canonical "WxH" shape tags for a rectangle list, deduped + sorted. */
function shapeSet(rects) {
  return [...new Set(rects.map((r) => `${r.w}x${r.h}`))].sort();
}

/* ── KEY VERIFICATION POINT 1: candidate rectangles ─────────────────────────
 * A clue of 6 has factor pairs 1×6, 6×1, 2×3, 3×2. Which survive depends on
 * the grid and the clue's position.
 */

// factorPairs sanity: 6 → four (w,h) pairs, all with product 6.
{
  const pairs = factorPairs(6);
  t.equal(pairs.length, 4, "factorPairs(6) has 4 pairs");
  t.ok(
    pairs.every((p) => p.w * p.h === 6),
    "every factorPairs(6) pair multiplies to 6"
  );
}

// Corner clue 6 on a 3×3 grid: only the shapes that fit are 3×2 and 2×3;
// 1×6 and 6×1 need a dimension of 6 and are dropped.
{
  const rects = candidateRects({ r: 0, c: 0, n: 6 }, 3, 3);
  t.deepEqual(shapeSet(rects), ["2x3", "3x2"], "corner-6 on 3×3 → only 2×3 & 3×2");
  t.equal(rects.length, 2, "corner-6 on 3×3 → exactly 2 candidates");
  t.ok(
    rects.every((rc) => rectInBounds(rc, 3, 3)),
    "every corner-6 candidate is in bounds"
  );
  t.ok(
    rects.every((rc) => rectContainsCell(rc, 0, 0)),
    "every corner-6 candidate contains the clue cell"
  );
}

// Center clue 6 on a 6×6 grid: all four orientations appear.
{
  const rects = candidateRects({ r: 2, c: 2, n: 6 }, 6, 6);
  t.deepEqual(
    shapeSet(rects),
    ["1x6", "2x3", "3x2", "6x1"],
    "center-6 on 6×6 → all four orientations present"
  );
  t.ok(
    rects.every((rc) => rectInBounds(rc, 6, 6)),
    "every center-6 candidate is in bounds"
  );
  t.ok(
    rects.every((rc) => rectContainsCell(rc, 2, 2)),
    "every center-6 candidate contains the clue cell"
  );
}

// A clue of 1 has exactly one candidate: the 1×1 cell it sits in.
{
  const rects = candidateRects({ r: 1, c: 1, n: 1 }, 5, 5);
  t.equal(rects.length, 1, "clue 1 → single 1×1 candidate");
  t.deepEqual(rects[0], { r: 1, c: 1, w: 1, h: 1 }, "clue 1 candidate is its own cell");
}

/* ── KEY VERIFICATION POINT 2: validity checker ─────────────────────────────
 * A known-good 3×3 partition passes; each broken variant fails with a reason.
 * Good puzzle: clue 6 covers rows 0–1 (2×3=6), clue 3 covers row 2 (1×3=3).
 */
const puzzle = { rows: 3, cols: 3, clues: [{ r: 0, c: 0, n: 6 }, { r: 2, c: 0, n: 3 }] };

function goodOwner() {
  const o = createOwnerGrid(3, 3);
  for (let c = 0; c < 3; c++) {
    o[0][c] = 0;
    o[1][c] = 0;
    o[2][c] = 1;
  }
  return o;
}

// Good partition → solved.
{
  const res = checkPartition(puzzle, goodOwner());
  t.ok(res.solved, "correct partition is solved");
  t.equal(res.unassignedCount, 0, "correct partition has no unassigned cells");
  t.ok(
    res.regions.every((rg) => rg.errors.length === 0),
    "correct partition has no region errors"
  );
}

// Broken: an unassigned cell.
{
  const o = goodOwner();
  o[1][1] = UNASSIGNED;
  const res = checkPartition(puzzle, o);
  t.ok(!res.solved, "partition with a hole is not solved");
  t.equal(res.unassignedCount, 1, "one unassigned cell counted");
  t.ok(
    res.errors.some((e) => /unassigned/.test(e)),
    "hole reported as an unassigned-cell error"
  );
}

// Broken: wrong area (clue expects 7 but its rectangle is 6 cells).
{
  const wrongPuzzle = { rows: 3, cols: 3, clues: [{ r: 0, c: 0, n: 7 }, { r: 2, c: 0, n: 3 }] };
  const res = checkPartition(wrongPuzzle, goodOwner());
  t.ok(!res.solved, "wrong-area partition is not solved");
  t.ok(
    res.regions[0].errors.some((e) => /area/.test(e)),
    "wrong area reported on the offending region"
  );
}

// Broken: non-rectangular region (L-shape of 4 cells for a clue of 4).
{
  const lPuzzle = { rows: 3, cols: 3, clues: [{ r: 0, c: 0, n: 4 }, { r: 2, c: 2, n: 5 }] };
  const o = createOwnerGrid(3, 3);
  // clue 0 owns an L: (0,0)(0,1)(0,2)(1,0) — bounding box 2×3, only 4 cells.
  o[0][0] = 0; o[0][1] = 0; o[0][2] = 0; o[1][0] = 0;
  // clue 1 owns the remaining 5 cells.
  o[1][1] = 1; o[1][2] = 1; o[2][0] = 1; o[2][1] = 1; o[2][2] = 1;
  const res = checkPartition(lPuzzle, o);
  t.ok(!res.solved, "L-shaped region partition is not solved");
  t.ok(
    res.regions[0].errors.some((e) => /rectangle/.test(e)),
    "non-rectangular region reported"
  );
}

/* ── Drag placement rules (validateRegionPlacement) ─────────────────────────
 * 4×4 grid, four 2×2 corner clues of 4.
 */
const grid4 = {
  rows: 4,
  cols: 4,
  clues: [
    { r: 0, c: 0, n: 4 }, // 0
    { r: 0, c: 3, n: 4 }, // 1
    { r: 3, c: 0, n: 4 }, // 2
    { r: 3, c: 3, n: 4 }, // 3
  ],
};

// Happy path.
{
  const o = createOwnerGrid(4, 4);
  const res = validateRegionPlacement(grid4, o, 0, { r: 0, c: 0, w: 2, h: 2 });
  t.ok(res.ok, "valid 2×2 placement for clue 0 accepted");
}

// Out of bounds.
{
  const o = createOwnerGrid(4, 4);
  const res = validateRegionPlacement(grid4, o, 3, { r: 3, c: 3, w: 2, h: 2 });
  t.ok(!res.ok && /outside/.test(res.reason), "off-grid rectangle rejected");
}

// Contains no number.
{
  const o = createOwnerGrid(4, 4);
  const res = validateRegionPlacement(grid4, o, 0, { r: 1, c: 1, w: 2, h: 2 });
  t.ok(!res.ok && /contain a number/.test(res.reason), "numberless rectangle rejected");
}

// Contains more than one number.
{
  const o = createOwnerGrid(4, 4);
  const res = validateRegionPlacement(grid4, o, 0, { r: 0, c: 0, w: 4, h: 1 });
  t.ok(!res.ok && /more than one number/.test(res.reason), "two-number rectangle rejected");
}

// Contains a different number.
{
  const o = createOwnerGrid(4, 4);
  // In-bounds 2×2 covering clue 1 (0,3) only, but requested for clue 0.
  const res = validateRegionPlacement(grid4, o, 0, { r: 0, c: 2, w: 2, h: 2 });
  t.ok(!res.ok && /different number/.test(res.reason), "wrong-clue rectangle rejected");
}

// Wrong area.
{
  const o = createOwnerGrid(4, 4);
  const res = validateRegionPlacement(grid4, o, 0, { r: 0, c: 0, w: 3, h: 2 });
  t.ok(!res.ok && /match the number/.test(res.reason), "wrong-area rectangle rejected");
}

// Overlaps an existing region.
{
  const o = createOwnerGrid(4, 4);
  o[1][1] = 1; // a cell already owned by a different clue
  const res = validateRegionPlacement(grid4, o, 0, { r: 0, c: 0, w: 2, h: 2 });
  t.ok(!res.ok && /overlaps/.test(res.reason), "overlapping rectangle rejected");
}

t.done();
