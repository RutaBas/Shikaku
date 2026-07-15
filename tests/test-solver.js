/*
 * test-solver.js — headless tests for the solver:
 *   • uniqueness counting (KEY VERIFICATION POINT 3)
 *   • propagation solves a T1-only puzzle with zero backtracking (POINT 5)
 *   • difficulty grading, hints, and check-against-solution
 * Run with:  node tests/test-solver.js
 */

const { makeRunner } = require("./assert.js");
const { createOwnerGrid, checkPartition, paintRegion } = require("../js/board.js");
const {
  countSolutions,
  hasUniqueSolution,
  solveFull,
  analyze,
  nextHint,
  checkAgainstSolution,
} = require("../js/solver.js");

const t = makeRunner("solver");

/* ── KEY VERIFICATION POINT 5: T1-only puzzle, zero backtracking ────────────
 * 1×5 strip: clue 2 at (0,0) forces cols 0–1; that prunes clue 3 (at (0,2))
 * down to a single candidate covering cols 2–4. Both moves are single-candidate
 * (T1) — no cell-cover or search needed.
 */
const t1Puzzle = { rows: 1, cols: 5, clues: [{ r: 0, c: 0, n: 2 }, { r: 0, c: 2, n: 3 }] };
{
  const stats = { branches: 0 };
  const count = countSolutions(t1Puzzle, 2, stats);
  t.equal(count, 1, "T1 puzzle has exactly one solution");
  t.equal(stats.branches, 0, "T1 puzzle solved by propagation with ZERO backtracking");
  t.equal(analyze(t1Puzzle).tier, 1, "T1 puzzle graded as tier 1");
}

/* ── KEY VERIFICATION POINT 3: uniqueness ───────────────────────────────────
 * Good puzzle (unique): 2×2 grid, one clue of 4 → the whole board.
 * Ambiguous puzzle (≥2): 2×2 grid with clues of 2 at opposite corners can be
 * split into two rows OR two columns.
 */
{
  const solo = { rows: 2, cols: 2, clues: [{ r: 0, c: 0, n: 4 }] };
  t.equal(countSolutions(solo, 2), 1, "single-region 2×2 is uniquely solvable");
  t.ok(hasUniqueSolution(solo), "hasUniqueSolution true for the good puzzle");

  const ambiguous = {
    rows: 2,
    cols: 2,
    clues: [{ r: 0, c: 0, n: 2 }, { r: 1, c: 1, n: 2 }],
  };
  t.ok(countSolutions(ambiguous, 5) >= 2, "opposite-corner 2s admit ≥2 solutions");
  t.ok(!hasUniqueSolution(ambiguous), "hasUniqueSolution false for the ambiguous puzzle");
}

/* ── solveFull produces a genuinely valid partition ─────────────────────────
 * Hand-built 3×3, unique: clue 6 (rows 0–1) + clue 3 (row 2).
 */
const p33 = { rows: 3, cols: 3, clues: [{ r: 0, c: 0, n: 6 }, { r: 2, c: 0, n: 3 }] };
{
  t.ok(hasUniqueSolution(p33), "3×3 test puzzle is unique");
  const sol = solveFull(p33);
  t.ok(sol !== null, "solveFull returns a solution grid");
  const res = checkPartition(p33, sol);
  t.ok(res.solved, "solveFull's grid passes the validity checker");
}

/* ── Difficulty grading ─────────────────────────────────────────────────────*/
{
  const a = analyze(p33);
  t.ok(a.unique && a.solvable, "analyze reports 3×3 solvable & unique");
  t.ok(a.tier >= 1 && a.tier <= 4, "analyze tier within 1–4");
}

/* ── Hints ──────────────────────────────────────────────────────────────────
 * From an empty board, nextHint proposes a real solution region. After placing
 * every region, nextHint returns null.
 */
{
  const empty = createOwnerGrid(3, 3);
  const hint = nextHint(p33, empty);
  t.ok(hint && typeof hint.clueIndex === "number" && hint.rect, "hint offered on empty board");

  const sol = solveFull(p33);
  let matchesSolution = true;
  for (let r = hint.rect.r; r < hint.rect.r + hint.rect.h; r++) {
    for (let c = hint.rect.c; c < hint.rect.c + hint.rect.w; c++) {
      if (sol[r][c] !== hint.clueIndex) matchesSolution = false;
    }
  }
  t.ok(matchesSolution, "hinted region agrees with the unique solution");

  t.equal(nextHint(p33, sol), null, "no hint once the board is fully solved");
}

/* ── Check against solution ─────────────────────────────────────────────────
 * A correct partial placement is consistent; a wrong one flags conflicts.
 */
{
  const sol = solveFull(p33);
  const good = createOwnerGrid(3, 3);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      if (sol[r][c] === 0) good[r][c] = 0;
    }
  }
  t.ok(checkAgainstSolution(p33, good).consistent, "correct partial is consistent");

  const bad = createOwnerGrid(3, 3);
  bad[2][0] = 0; // (2,0) belongs to clue 1 in the solution, not clue 0
  const chk = checkAgainstSolution(p33, bad);
  t.ok(!chk.consistent && chk.conflicts.length >= 1, "wrong partial flags a conflict");
}

t.done();
