/*
 * solver.js — the Shikaku solver: constraint propagation + backtracking search,
 * uniqueness counting, difficulty grading, and hint generation. Written and
 * tested before the generator and UI (solver-first).
 *
 * ── Model ───────────────────────────────────────────────────────────────────
 * Solving is an exact-cover problem: choose exactly one candidate rectangle per
 * clue so the chosen rectangles tile the whole grid with no overlaps. A working
 * `state` carries, per clue, the list of still-possible candidate rectangles
 * (`cands[i]`) and an `owner` grid recording committed assignments.
 *
 * ── Deduction tiers (difficulty grading) ────────────────────────────────────
 *   T1  single-candidate clue   — a clue with exactly one rectangle left.
 *   T2  unique-cover cell        — an empty cell reachable by exactly one
 *                                  remaining candidate (across all clues).
 *   T3  common-cell pruning      — cells shared by ALL of a clue's remaining
 *                                  candidates belong to that clue, so other
 *                                  clues' candidates covering them are pruned.
 *   T4  requires search          — propagation (T1–T3) stalls; a hypothesis
 *                                  (backtracking) is needed.
 * `analyze()` reports the minimal tier that solves the puzzle by propagation
 * alone (4 meaning "needs search"). Propagation with these monotone pruning
 * rules is confluent, so this minimal tier is well defined.
 */

// Import half of the shared-scope pattern — Node only; in the browser these are
// already ambient globals from board.js's <script> tag.
if (typeof module !== "undefined") Object.assign(global, require("./board.js"));

/* ── State ─────────────────────────────────────────────────────────────────── */

/** Candidate rectangles for clue i that also contain no OTHER clue. */
function validCandidates(puzzle, i) {
  const clue = puzzle.clues[i];
  return candidateRects(clue, puzzle.rows, puzzle.cols).filter((rect) => {
    for (let j = 0; j < puzzle.clues.length; j++) {
      if (j === i) continue;
      const cj = puzzle.clues[j];
      if (rectContainsCell(rect, cj.r, cj.c)) return false;
    }
    return true;
  });
}

function initialState(puzzle) {
  return {
    puzzle,
    owner: createOwnerGrid(puzzle.rows, puzzle.cols),
    cands: puzzle.clues.map((_, i) => validCandidates(puzzle, i)),
    assigned: puzzle.clues.map(() => null),
    assignedCount: 0,
    trace: [], // ordered list of {clueIndex, rect} as they get committed
  };
}

function cloneState(state) {
  return {
    puzzle: state.puzzle,
    owner: state.owner.map((row) => row.slice()),
    cands: state.cands.map((a) => a.slice()),
    assigned: state.assigned.slice(),
    assignedCount: state.assignedCount,
    trace: state.trace.slice(),
  };
}

/** Commit `rect` to clue i: paint it, fix its candidate set, prune overlaps. */
function assignRect(state, i, rect) {
  paintRegion(state.owner, i, rect);
  state.assigned[i] = rect;
  state.assignedCount++;
  state.cands[i] = [rect];
  state.trace.push({ clueIndex: i, rect });
  for (let j = 0; j < state.puzzle.clues.length; j++) {
    if (j === i || state.assigned[j]) continue;
    state.cands[j] = state.cands[j].filter((rc) => !rectsOverlap(rc, rect));
  }
}

/* ── Propagation rules ─────────────────────────────────────────────────────── */

/** Map each still-empty cell → { list: [{i, rect}, ...] } of covering candidates. */
function buildCoverMap(state) {
  const cols = state.puzzle.cols;
  const map = new Map();
  for (let i = 0; i < state.puzzle.clues.length; i++) {
    if (state.assigned[i]) continue;
    for (const rect of state.cands[i]) {
      for (let r = rect.r; r < rect.r + rect.h; r++) {
        for (let c = rect.c; c < rect.c + rect.w; c++) {
          const key = r * cols + c;
          let e = map.get(key);
          if (!e) {
            e = { list: [] };
            map.set(key, e);
          }
          e.list.push({ i, rect });
        }
      }
    }
  }
  return map;
}

/*
 * T3: for each clue, cells shared by every one of its remaining candidates are
 * forced to belong to that clue — so remove those cells from other clues'
 * candidates. Returns true if anything was pruned.
 */
function commonCellPrune(state) {
  const { puzzle } = state;
  const cols = puzzle.cols;
  let pruned = false;

  for (let i = 0; i < puzzle.clues.length; i++) {
    if (state.assigned[i]) continue;
    const cands = state.cands[i];
    if (cands.length < 2) continue;

    // Intersection of cell sets across all of clue i's candidates.
    let inter = null;
    for (const rect of cands) {
      const cells = new Set();
      for (let r = rect.r; r < rect.r + rect.h; r++) {
        for (let c = rect.c; c < rect.c + rect.w; c++) cells.add(r * cols + c);
      }
      if (inter === null) {
        inter = cells;
      } else {
        for (const k of [...inter]) if (!cells.has(k)) inter.delete(k);
      }
      if (inter.size === 0) break;
    }
    if (!inter || inter.size === 0) continue;

    for (let j = 0; j < puzzle.clues.length; j++) {
      if (j === i || state.assigned[j]) continue;
      const before = state.cands[j].length;
      state.cands[j] = state.cands[j].filter((rect) => {
        for (const k of inter) {
          const r = Math.floor(k / cols);
          const c = k % cols;
          if (rectContainsCell(rect, r, c)) return false;
        }
        return true;
      });
      if (state.cands[j].length !== before) pruned = true;
    }
  }
  return pruned;
}

/*
 * Run propagation to a fixpoint using techniques up to `maxTier`. Mutates
 * `state`. Returns { contradiction, solved, usedTier } where usedTier is the
 * highest technique index that produced progress.
 */
function propagate(state, maxTier) {
  const clues = state.puzzle.clues;
  const n = clues.length;
  const { rows, cols } = state.puzzle;
  let usedTier = 0;

  while (true) {
    for (let i = 0; i < n; i++) {
      if (!state.assigned[i] && state.cands[i].length === 0) {
        return { contradiction: true, solved: false, usedTier };
      }
    }
    if (state.assignedCount === n) return { contradiction: false, solved: true, usedTier };

    // T1 — single-candidate clue.
    let progressed = false;
    for (let i = 0; i < n; i++) {
      if (!state.assigned[i] && state.cands[i].length === 1) {
        assignRect(state, i, state.cands[i][0]);
        usedTier = Math.max(usedTier, 1);
        progressed = true;
        break;
      }
    }
    if (progressed) continue;

    // T2 — unique-cover cell.
    if (maxTier >= 2) {
      const map = buildCoverMap(state);
      let assignedCell = false;
      for (let r = 0; r < rows && !assignedCell; r++) {
        for (let c = 0; c < cols; c++) {
          if (state.owner[r][c] !== UNASSIGNED) continue;
          const e = map.get(r * cols + c);
          if (!e) return { contradiction: true, solved: false, usedTier };
          if (e.list.length === 1) {
            assignRect(state, e.list[0].i, e.list[0].rect);
            usedTier = Math.max(usedTier, 2);
            assignedCell = true;
            break;
          }
        }
      }
      if (assignedCell) continue;
    }

    // T3 — common-cell pruning.
    if (maxTier >= 3 && commonCellPrune(state)) {
      usedTier = Math.max(usedTier, 3);
      continue;
    }

    return { contradiction: false, solved: state.assignedCount === n, usedTier };
  }
}

/* ── Search (backtracking over the branching clue) ─────────────────────────── */

/** Index of the unassigned clue with the fewest remaining candidates (≥2). */
function branchingClue(state) {
  let bi = -1;
  let best = Infinity;
  for (let i = 0; i < state.puzzle.clues.length; i++) {
    if (state.assigned[i]) continue;
    const l = state.cands[i].length;
    if (l >= 2 && l < best) {
      best = l;
      bi = i;
    }
  }
  return bi;
}

function countRec(state, cap, stats) {
  const pr = propagate(state, 3);
  if (pr.contradiction) return 0;
  if (pr.solved) return 1;
  const bi = branchingClue(state);
  if (bi === -1) return 0; // unsolved but nothing to branch on → dead end
  stats.branches++;
  let total = 0;
  for (const rect of state.cands[bi]) {
    const clone = cloneState(state);
    assignRect(clone, bi, rect);
    total += countRec(clone, cap, stats);
    if (total >= cap) return total;
  }
  return total;
}

/** Number of solutions, counted up to `cap` (default 2 — enough for uniqueness). */
function countSolutions(puzzle, cap = 2, stats) {
  return countRec(initialState(puzzle), cap, stats || { branches: 0 });
}

function hasUniqueSolution(puzzle) {
  return countSolutions(puzzle, 2) === 1;
}

function solveRec(state) {
  const pr = propagate(state, 3);
  if (pr.contradiction) return null;
  if (pr.solved) return state.owner;
  const bi = branchingClue(state);
  if (bi === -1) return null;
  for (const rect of state.cands[bi]) {
    const clone = cloneState(state);
    assignRect(clone, bi, rect);
    const sol = solveRec(clone);
    if (sol) return sol;
  }
  return null;
}

/** The `owner` grid of one solution (the unique one for a valid puzzle), or null. */
function solveFull(puzzle) {
  return solveRec(initialState(puzzle));
}

/*
 * gradeTier — minimal deduction tier (1–3) that solves the puzzle by
 * propagation alone, or 4 if it needs search. Does NOT check uniqueness; pair
 * it with hasUniqueSolution when grading generated puzzles.
 */
function gradeTier(puzzle) {
  for (let tt = 1; tt <= 3; tt++) {
    const s = initialState(puzzle);
    const pr = propagate(s, tt);
    if (!pr.contradiction && pr.solved) return tt;
  }
  return 4;
}

/*
 * analyze — { solvable, unique, tier }. tier is the minimal deduction tier
 * (1–3) that solves the puzzle by propagation alone, or 4 if it needs search.
 */
function analyze(puzzle) {
  const count = countSolutions(puzzle, 2);
  return { solvable: count >= 1, unique: count === 1, tier: gradeTier(puzzle) };
}

/* ── Hints & checking (operate against the player's current owner grid) ────── */

/** True if every cell of `rect` is already owned by clue i in `owner`. */
function regionPlaced(owner, i, rect) {
  for (let r = rect.r; r < rect.r + rect.h; r++) {
    for (let c = rect.c; c < rect.c + rect.w; c++) {
      if (owner[r][c] !== i) return false;
    }
  }
  return true;
}

/** Bounding-box rectangle of the cells owned by clue i in `owner`, or null. */
function rectFromOwner(owner, clueIndex) {
  let minR = Infinity, minC = Infinity, maxR = -1, maxC = -1;
  for (let r = 0; r < owner.length; r++) {
    for (let c = 0; c < owner[r].length; c++) {
      if (owner[r][c] === clueIndex) {
        if (r < minR) minR = r;
        if (c < minC) minC = c;
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
    }
  }
  if (maxR < 0) return null;
  return { r: minR, c: minC, w: maxC - minC + 1, h: maxR - minR + 1 };
}

/** Propagate from empty and return the ordered trace of forced assignments. */
function solveWithTrace(puzzle) {
  const state = initialState(puzzle);
  const pr = propagate(state, 3);
  return { solved: !pr.contradiction && pr.solved, trace: state.trace, owner: state.owner };
}

/*
 * nextHint — the next region the player should place, as { clueIndex, rect }.
 * Prefers the next forced move in the deduction order (independent of any wrong
 * moves the player made); for search-only puzzles, falls back to the first
 * solution region not yet correctly placed. Returns null if nothing remains.
 */
function nextHint(puzzle, playerOwner) {
  const { trace } = solveWithTrace(puzzle);
  for (const step of trace) {
    if (!regionPlaced(playerOwner, step.clueIndex, step.rect)) return step;
  }
  const sol = solveFull(puzzle);
  if (!sol) return null;
  for (let i = 0; i < puzzle.clues.length; i++) {
    const rect = rectFromOwner(sol, i);
    if (rect && !regionPlaced(playerOwner, i, rect)) return { clueIndex: i, rect };
  }
  return null;
}

/*
 * checkAgainstSolution — is the player's partial partition consistent with the
 * unique solution? Returns { consistent, conflicts:[{r,c}], noSolution }.
 * Only committed cells (owner !== UNASSIGNED) are compared.
 */
function checkAgainstSolution(puzzle, playerOwner) {
  const sol = solveFull(puzzle);
  if (!sol) return { consistent: false, conflicts: [], noSolution: true };
  const conflicts = [];
  for (let r = 0; r < puzzle.rows; r++) {
    for (let c = 0; c < puzzle.cols; c++) {
      if (playerOwner[r][c] !== UNASSIGNED && playerOwner[r][c] !== sol[r][c]) {
        conflicts.push({ r, c });
      }
    }
  }
  return { consistent: conflicts.length === 0, conflicts, noSolution: false };
}

/* ── Node export half ──────────────────────────────────────────────────────── */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    initialState,
    validCandidates,
    propagate,
    countSolutions,
    hasUniqueSolution,
    solveFull,
    analyze,
    gradeTier,
    solveWithTrace,
    nextHint,
    checkAgainstSolution,
    rectFromOwner,
    regionPlaced,
  };
}
