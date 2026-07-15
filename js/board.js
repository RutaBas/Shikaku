/*
 * board.js — Shikaku grid model, candidate-rectangle enumeration, and the
 * validity checker. This is the shared substrate for the solver, generator,
 * and UI.
 *
 * Like the rest of the portfolio, this file runs both as a browser <script>
 * (its top-level names become ambient globals shared with every other script
 * tag on the page) and under Node for headless tests. To avoid duplicate-
 * declaration SyntaxErrors in the browser's single shared script scope, files
 * NEVER redeclare a same-named binding from another file: dependencies are only
 * pulled in behind a Node guard and assigned onto `global`. board.js has no
 * dependencies, so it only needs the export half of that pattern.
 *
 * ── Puzzle definition ───────────────────────────────────────────────────────
 *   {
 *     rows, cols,                       // grid dimensions
 *     clues: [ { r, c, n }, ... ]       // one numbered cell per region; n = area
 *   }
 *
 * ── A rectangle ─────────────────────────────────────────────────────────────
 *   { r, c, w, h }   // top-left cell (r,c), width w (cols), height h (rows).
 *   Covers rows r..r+h-1 and cols c..c+w-1. Area = w*h.
 *
 * ── Play / solution state ───────────────────────────────────────────────────
 *   A partition assigns every cell to a region. We represent it as `owner`,
 *   a rows×cols grid where each cell holds a clue index (0..clues.length-1) or
 *   UNASSIGNED (-1). Region k is "the cells owned by clue k"; because every
 *   valid region is a rectangle anchored on its clue, an `owner` grid plus the
 *   clue list fully describes a partition.
 */

const UNASSIGNED = -1;

/* ── Rectangle helpers ─────────────────────────────────────────────────────── */

/** True if rectangle `rect` lies fully inside a rows×cols grid. */
function rectInBounds(rect, rows, cols) {
  return (
    rect.r >= 0 &&
    rect.c >= 0 &&
    rect.r + rect.h <= rows &&
    rect.c + rect.w <= cols
  );
}

/** True if cell (r,c) is inside rectangle `rect`. */
function rectContainsCell(rect, r, c) {
  return (
    r >= rect.r &&
    r < rect.r + rect.h &&
    c >= rect.c &&
    c < rect.c + rect.w
  );
}

/** True if two rectangles share at least one cell. */
function rectsOverlap(a, b) {
  return (
    a.c < b.c + b.w &&
    b.c < a.c + a.w &&
    a.r < b.r + b.h &&
    b.r < a.r + a.h
  );
}

/** All integer factor pairs (w, h) with w*h === area, both orientations. */
function factorPairs(area) {
  const pairs = [];
  for (let h = 1; h <= area; h++) {
    if (area % h === 0) pairs.push({ w: area / h, h });
  }
  return pairs;
}

/*
 * Candidate rectangles for a clue: every axis-aligned rectangle whose area
 * equals the clue value, that contains the clue's cell, and that fits inside
 * the grid. A clue of 6 at an interior cell of a big grid yields 1×6, 6×1,
 * 2×3, 3×2 (each in every position that still covers the clue cell); the same
 * clue in a corner drops the orientations/positions that would fall off-grid.
 */
function candidateRects(clue, rows, cols) {
  const rects = [];
  for (const { w, h } of factorPairs(clue.n)) {
    // The rectangle must cover (clue.r, clue.c). Its top-left row can range
    // over the h rows ending at/above clue.r that keep the clue inside it,
    // similarly for columns — then we clamp to the grid.
    const rMin = Math.max(0, clue.r - h + 1);
    const rMax = Math.min(clue.r, rows - h);
    const cMin = Math.max(0, clue.c - w + 1);
    const cMax = Math.min(clue.c, cols - w);
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        rects.push({ r, c, w, h });
      }
    }
  }
  return rects;
}

/* ── State construction ────────────────────────────────────────────────────── */

/** A fresh rows×cols `owner` grid with every cell UNASSIGNED. */
function createOwnerGrid(rows, cols) {
  const grid = [];
  for (let r = 0; r < rows; r++) grid.push(new Array(cols).fill(UNASSIGNED));
  return grid;
}

/* ── Validity checker ──────────────────────────────────────────────────────── */

/*
 * checkPartition — evaluate an `owner` grid against a puzzle. Returns:
 *   {
 *     solved,            // true only if the whole grid is a valid partition
 *     unassignedCount,   // cells still UNASSIGNED
 *     regions: [         // one entry per clue, index-aligned with puzzle.clues
 *       { clueIndex, area, expected, rect|null, rectangular, containsClue,
 *         cellCount, errors: [ ...reason strings ] }
 *     ],
 *     errors,            // grid-wide reason strings
 *   }
 *
 * Because `owner` assigns each cell to exactly one clue, overlaps are
 * impossible by construction and "every cell assigned exactly once" reduces to
 * "no cell is UNASSIGNED". The remaining obligations are checked per region:
 * the owned cells must form a solid rectangle, must include the clue cell, and
 * the rectangle's area must equal the clue value.
 */
function checkPartition(puzzle, owner) {
  const { rows, cols, clues } = puzzle;
  const regions = clues.map((clue, i) => ({
    clueIndex: i,
    expected: clue.n,
    area: 0,
    cellCount: 0,
    rect: null,
    rectangular: false,
    containsClue: false,
    errors: [],
  }));

  // Collect the bounding box and cell count of each clue's owned cells.
  const minR = new Array(clues.length).fill(Infinity);
  const minC = new Array(clues.length).fill(Infinity);
  const maxR = new Array(clues.length).fill(-Infinity);
  const maxC = new Array(clues.length).fill(-Infinity);
  let unassignedCount = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = owner[r][c];
      if (k === UNASSIGNED) {
        unassignedCount++;
        continue;
      }
      regions[k].cellCount++;
      if (r < minR[k]) minR[k] = r;
      if (c < minC[k]) minC[k] = c;
      if (r > maxR[k]) maxR[k] = r;
      if (c > maxC[k]) maxC[k] = c;
    }
  }

  let allRegionsValid = true;

  clues.forEach((clue, k) => {
    const reg = regions[k];
    reg.area = reg.cellCount;

    if (reg.cellCount === 0) {
      reg.errors.push("region is empty");
      allRegionsValid = false;
      return;
    }

    const rect = {
      r: minR[k],
      c: minC[k],
      w: maxC[k] - minC[k] + 1,
      h: maxR[k] - minR[k] + 1,
    };
    reg.rect = rect;

    // A region is a solid rectangle iff its cell count fills its bounding box.
    reg.rectangular = reg.cellCount === rect.w * rect.h;
    if (!reg.rectangular) {
      reg.errors.push("region is not a solid rectangle");
      allRegionsValid = false;
    }

    reg.containsClue = rectContainsCell(rect, clue.r, clue.c);
    if (!reg.containsClue) {
      reg.errors.push("region does not contain its number");
      allRegionsValid = false;
    }

    if (reg.area !== reg.expected) {
      reg.errors.push(`area ${reg.area} ≠ number ${reg.expected}`);
      allRegionsValid = false;
    }
  });

  const errors = [];
  if (unassignedCount > 0) {
    errors.push(`${unassignedCount} cell(s) unassigned`);
  }

  const solved = unassignedCount === 0 && allRegionsValid;
  return { solved, unassignedCount, regions, errors };
}

/*
 * validateRegionPlacement — can rectangle `rect` be committed as clue k's
 * region right now, given the current `owner` grid? Used to accept/reject a
 * drag with a specific reason. Independent of the solver.
 *
 * Returns { ok, reason }. Requirements:
 *   - the rectangle fits in the grid,
 *   - it contains exactly one clue, and that clue is clue k,
 *   - its area equals clue k's number,
 *   - none of its cells are already owned by a *different* clue.
 */
function validateRegionPlacement(puzzle, owner, clueIndex, rect) {
  const { rows, cols, clues } = puzzle;

  if (!rectInBounds(rect, rows, cols)) {
    return { ok: false, reason: "Rectangle falls outside the grid" };
  }

  const cluesInside = [];
  clues.forEach((clue, i) => {
    if (rectContainsCell(rect, clue.r, clue.c)) cluesInside.push(i);
  });

  if (cluesInside.length === 0) {
    return { ok: false, reason: "Rectangle must contain a number" };
  }
  if (cluesInside.length > 1) {
    return { ok: false, reason: "Rectangle contains more than one number" };
  }
  if (cluesInside[0] !== clueIndex) {
    return { ok: false, reason: "Rectangle contains a different number" };
  }

  const area = rect.w * rect.h;
  if (area !== clues[clueIndex].n) {
    return {
      ok: false,
      reason: `Area ${area} doesn't match the number ${clues[clueIndex].n}`,
    };
  }

  for (let r = rect.r; r < rect.r + rect.h; r++) {
    for (let c = rect.c; c < rect.c + rect.w; c++) {
      const k = owner[r][c];
      if (k !== UNASSIGNED && k !== clueIndex) {
        return { ok: false, reason: "Rectangle overlaps another region" };
      }
    }
  }

  return { ok: true, reason: null };
}

/** Stamp rectangle `rect` into `owner` as belonging to clue k (mutates). */
function paintRegion(owner, clueIndex, rect) {
  for (let r = rect.r; r < rect.r + rect.h; r++) {
    for (let c = rect.c; c < rect.c + rect.w; c++) {
      owner[r][c] = clueIndex;
    }
  }
}

/** Clear every cell currently owned by clue k back to UNASSIGNED (mutates). */
function clearRegion(owner, clueIndex) {
  for (let r = 0; r < owner.length; r++) {
    for (let c = 0; c < owner[r].length; c++) {
      if (owner[r][c] === clueIndex) owner[r][c] = UNASSIGNED;
    }
  }
}

/* ── Node export half of the shared-scope pattern (no import half needed) ── */
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    UNASSIGNED,
    rectInBounds,
    rectContainsCell,
    rectsOverlap,
    factorPairs,
    candidateRects,
    createOwnerGrid,
    checkPartition,
    validateRegionPlacement,
    paintRegion,
    clearRegion,
  };
}
