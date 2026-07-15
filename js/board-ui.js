/*
 * board-ui.js — renders the Shikaku grid and handles all interaction through a
 * single pointer path (mouse + touch) plus keyboard. It owns no game rules: it
 * reads a `game` object and calls back into main.js to attempt/erase/preview.
 *
 * Callbacks: { attemptRect(rect), eraseRegionAt(r,c), tapClue(clueIndex) }
 */

const BoardUI = (function () {
  let container, game, cb, gridEl, cellEls, overlayEl, rows, cols;
  let dragging = false, startCell = null, curCell = null, previewCells = [];
  let candTimer = null;

  const REGION_HUES = [8, 200, 130, 45, 280, 170, 330, 95, 250, 20, 310, 60];

  function mount(_container, _game, _cb) {
    container = _container;
    game = _game;
    cb = _cb;
    build();
    render();
  }

  function build() {
    rows = game.puzzle.rows;
    cols = game.puzzle.cols;
    container.innerHTML = "";
    gridEl = document.createElement("div");
    gridEl.className = "grid";
    gridEl.style.setProperty("--cols", cols);
    gridEl.style.setProperty("--rows", rows);

    cellEls = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        const el = document.createElement("div");
        el.className = "cell";
        el.dataset.r = r;
        el.dataset.c = c;
        gridEl.appendChild(el);
        row.push(el);
      }
      cellEls.push(row);
    }
    // Clue markers.
    game.puzzle.clues.forEach((clue, i) => {
      const num = document.createElement("span");
      num.className = "num";
      num.textContent = clue.n;
      num.dataset.clue = i;
      cellEls[clue.r][clue.c].appendChild(num);
    });

    overlayEl = document.createElement("div");
    overlayEl.className = "overlay";
    gridEl.appendChild(overlayEl);

    attach();
    container.appendChild(gridEl);
  }

  /* ── Candidate-rectangle "think ahead" outlines ────────────────────────── */
  function showCandidates(rects) {
    clearCandidates();
    rects.forEach((rc) => {
      const d = document.createElement("div");
      d.className = "cand";
      d.style.left = (rc.c / cols) * 100 + "%";
      d.style.top = (rc.r / rows) * 100 + "%";
      d.style.width = (rc.w / cols) * 100 + "%";
      d.style.height = (rc.h / rows) * 100 + "%";
      overlayEl.appendChild(d);
    });
    candTimer = setTimeout(clearCandidates, 1800);
  }
  function clearCandidates() {
    if (candTimer) { clearTimeout(candTimer); candTimer = null; }
    if (overlayEl) overlayEl.innerHTML = "";
  }

  /* ── Pointer geometry ──────────────────────────────────────────────────── */
  function cellFromEvent(e) {
    const box = gridEl.getBoundingClientRect();
    let c = Math.floor(((e.clientX - box.left) / box.width) * cols);
    let r = Math.floor(((e.clientY - box.top) / box.height) * rows);
    r = Math.max(0, Math.min(rows - 1, r));
    c = Math.max(0, Math.min(cols - 1, c));
    return { r, c };
  }
  function rectFrom(a, b) {
    const r = Math.min(a.r, b.r), c = Math.min(a.c, b.c);
    return { r, c, w: Math.abs(a.c - b.c) + 1, h: Math.abs(a.r - b.r) + 1 };
  }
  function clueAt(r, c) {
    return game.puzzle.clues.findIndex((cl) => cl.r === r && cl.c === c);
  }

  function attach() {
    gridEl.addEventListener("pointerdown", onDown);
    gridEl.addEventListener("pointermove", onMove);
    gridEl.addEventListener("pointerup", onUp);
    gridEl.addEventListener("pointercancel", onUp);
    gridEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const cell = cellFromEvent(e);
      cb.eraseRegionAt(cell.r, cell.c);
    });
  }

  function onDown(e) {
    if (e.button === 2) return; // right-click handled by contextmenu
    e.preventDefault();
    clearCandidates();
    const cell = cellFromEvent(e);
    if (game.mode === "erase") {
      cb.eraseRegionAt(cell.r, cell.c);
      return;
    }
    dragging = true;
    startCell = cell;
    curCell = cell;
    try { gridEl.setPointerCapture(e.pointerId); } catch (_) {}
    setPreview(rectFrom(startCell, curCell));
  }
  function onMove(e) {
    if (!dragging) return;
    const cell = cellFromEvent(e);
    if (cell.r !== curCell.r || cell.c !== curCell.c) {
      curCell = cell;
      setPreview(rectFrom(startCell, curCell));
    }
  }
  function onUp(e) {
    if (!dragging) return;
    dragging = false;
    clearPreview();
    const rect = rectFrom(startCell, curCell);
    const isTap = rect.w === 1 && rect.h === 1;
    if (isTap) {
      const ci = clueAt(rect.r, rect.c);
      if (ci >= 0) {
        // A "1" is its own 1×1 tile — tapping it places it. Any other number
        // shows its candidate tiles to think ahead.
        if (game.puzzle.clues[ci].n === 1) { cb.attemptRect(rect); return; }
        cb.tapClue(ci);
        return;
      }
    }
    cb.attemptRect(rect);
  }

  /* ── Drag preview ──────────────────────────────────────────────────────── */
  function setPreview(rect) {
    clearPreview();
    const inside = [];
    game.puzzle.clues.forEach((cl, i) => {
      if (rectContainsCell(rect, cl.r, cl.c)) inside.push(i);
    });
    let ok = false;
    if (inside.length === 1) {
      ok = validateRegionPlacement(game.puzzle, game.owner, inside[0], rect).ok;
    }
    const cls = ok ? "preview-ok" : "preview-bad";
    for (let r = rect.r; r < rect.r + rect.h && r < rows; r++) {
      for (let c = rect.c; c < rect.c + rect.w && c < cols; c++) {
        cellEls[r][c].classList.add(cls);
        previewCells.push([r, c, cls]);
      }
    }
  }
  function clearPreview() {
    previewCells.forEach(([r, c, cls]) => cellEls[r][c].classList.remove(cls));
    previewCells = [];
  }

  /* ── Region-boundary thickness ─────────────────────────────────────────── */
  function isThick(owner, r, c, dr, dc) {
    const me = owner[r][c];
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) return me !== UNASSIGNED;
    const nb = owner[nr][nc];
    if (me === nb) return false;
    return me !== UNASSIGNED || nb !== UNASSIGNED;
  }
  function borderShadow(owner, r, c) {
    const parts = [];
    if (isThick(owner, r, c, -1, 0)) parts.push("inset 0 3px 0 0 var(--edge)");
    if (isThick(owner, r, c, 1, 0)) parts.push("inset 0 -3px 0 0 var(--edge)");
    if (isThick(owner, r, c, 0, -1)) parts.push("inset 3px 0 0 0 var(--edge)");
    if (isThick(owner, r, c, 0, 1)) parts.push("inset -3px 0 0 0 var(--edge)");
    return parts.join(", ");
  }

  /* ── Render (full state → DOM) ─────────────────────────────────────────── */
  function render() {
    const { owner } = game;
    const conflicts = new Set((game.conflictCells || []).map((p) => p.r * cols + p.c));
    const hintSet = new Set();
    if (game.hintRect) {
      const h = game.hintRect;
      for (let r = h.r; r < h.r + h.h; r++)
        for (let c = h.c; c < h.c + h.w; c++) hintSet.add(r * cols + c);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const el = cellEls[r][c];
        const k = owner[r][c];
        el.className = "cell" + (k !== UNASSIGNED ? " assigned" : "");
        if (k !== UNASSIGNED) el.style.setProperty("--rh", REGION_HUES[k % REGION_HUES.length]);
        else el.style.removeProperty("--rh");
        el.style.boxShadow = borderShadow(owner, r, c);
        if (conflicts.has(r * cols + c)) el.classList.add("conflict");
        if (hintSet.has(r * cols + c)) el.classList.add("hint");
        if (game.cursor && game.cursor.r === r && game.cursor.c === c)
          el.classList.add("cursor");
      }
    }
    // Clue "satisfied" styling: its cell is owned by its own region.
    game.puzzle.clues.forEach((clue, i) => {
      const span = cellEls[clue.r][clue.c].querySelector(".num");
      if (span) span.classList.toggle("done", owner[clue.r][clue.c] === i);
    });
  }

  function setMode(mode) {
    game.mode = mode;
    gridEl.classList.toggle("erasing", mode === "erase");
  }

  return {
    mount, render, setMode, showCandidates, clearCandidates,
    setPreview, clearPreview,
  };
})();
