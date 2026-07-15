/*
 * main.js — the controller. Owns game state, drives the generator/solver,
 * wires UI + BoardUI, and handles persistence, timer, keyboard, and win flow.
 */

(function () {
  const $ = (id) => document.getElementById(id);

  let game = null;
  let timerId = null;

  /* ── Time ──────────────────────────────────────────────────────────────── */
  function elapsed() {
    return game.baseElapsed + (Date.now() - game.startedAt);
  }
  function startTimer() {
    stopTimer();
    timerId = setInterval(() => {
      if (!game || game.won) return;
      UI.setTimer(elapsed());
    }, 250);
  }
  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  /* ── Progress / persistence ────────────────────────────────────────────── */
  function ownedCount(i) {
    let n = 0;
    for (let r = 0; r < game.puzzle.rows; r++)
      for (let c = 0; c < game.puzzle.cols; c++)
        if (game.owner[r][c] === i) n++;
    return n;
  }
  function completeCount() {
    return game.puzzle.clues.reduce((s, cl, i) => s + (ownedCount(i) === cl.n ? 1 : 0), 0);
  }
  function refreshProgress() {
    UI.setProgress(completeCount(), game.puzzle.clues.length);
  }
  function persist() {
    if (!game || game.won) return;
    saveGame({
      tierId: game.tier.id,
      puzzle: game.puzzle,
      solution: game.solution,
      owner: game.owner,
      elapsedMs: elapsed(),
    });
  }

  /* ── Start / restore ───────────────────────────────────────────────────── */
  function refreshStart() {
    UI.buildStartScreen(TIERS, loadStats(), !!loadGame(), {
      onPick: (tier) => newGame(tier),
      onContinue: continueGame,
    });
  }

  function beginGame(tier, puzzle, solution, owner, baseElapsed) {
    game = {
      tier, puzzle, solution, owner,
      mode: "draw",
      history: [],
      conflictCells: [],
      hintRect: null,
      cursor: { r: 0, c: 0 },
      anchor: { r: 0, c: 0 },
      baseElapsed: baseElapsed || 0,
      startedAt: Date.now(),
      won: false,
    };
    UI.setTitle(tier.name);
    UI.setEraseActive(false);
    UI.showScreen("game");
    BoardUI.mount($("board"), game, {
      attemptRect, eraseRegionAt, tapClue,
    });
    refreshProgress();
    UI.setTimer(elapsed());
    startTimer();
  }

  function newGame(tier) {
    UI.toast("Building a fresh " + tier.name + "…", "info");
    // Let the toast paint before the (fast) synchronous generation.
    setTimeout(() => {
      let res = null;
      for (let tries = 0; tries < 4 && !res; tries++) {
        res = generatePuzzle(tier, mulberry32(randomSeed()));
      }
      if (!res) { UI.toast("Couldn't build a puzzle — try again", "error"); return; }
      const owner = createOwnerGrid(res.puzzle.rows, res.puzzle.cols);
      beginGame(tier, res.puzzle, res.solution, owner, 0);
      recordPlayed(tier.id);
      persist();
    }, 20);
  }

  function continueGame() {
    const saved = loadGame();
    if (!saved) return;
    const tier = tierById(saved.tierId) || TIERS[0];
    beginGame(tier, saved.puzzle, saved.solution, saved.owner, saved.elapsedMs || 0);
  }

  /* ── Move history (undo) ───────────────────────────────────────────────── */
  function snapshot() {
    game.history.push(game.owner.map((row) => row.slice()));
    if (game.history.length > 300) game.history.shift();
  }
  function undo() {
    if (!game.history.length) { UI.toast("Nothing to undo", "info"); return; }
    game.owner = game.history.pop();
    game.conflictCells = [];
    BoardUI.render();
    refreshProgress();
    persist();
  }

  /* ── Interaction callbacks ─────────────────────────────────────────────── */
  function attemptRect(rect) {
    game.conflictCells = [];
    const inside = [];
    game.puzzle.clues.forEach((cl, i) => {
      if (rectContainsCell(rect, cl.r, cl.c)) inside.push(i);
    });
    if (inside.length === 0) { UI.toast("Tile must contain a number", "error"); return; }
    if (inside.length > 1) { UI.toast("Tile covers more than one number", "error"); return; }
    const ci = inside[0];
    const res = validateRegionPlacement(game.puzzle, game.owner, ci, rect);
    if (!res.ok) { UI.toast(res.reason, "error"); return; }

    snapshot();
    clearRegion(game.owner, ci); // allow re-placing a number's tile
    paintRegion(game.owner, ci, rect);
    game.hintRect = null;
    BoardUI.render();
    refreshProgress();
    persist();
    checkWin();
  }

  function eraseRegionAt(r, c) {
    const k = game.owner[r][c];
    if (k === UNASSIGNED) return;
    snapshot();
    clearRegion(game.owner, k);
    game.conflictCells = [];
    BoardUI.render();
    refreshProgress();
    persist();
  }

  function tapClue(clueIndex) {
    const clue = game.puzzle.clues[clueIndex];
    const rects = candidateRects(clue, game.puzzle.rows, game.puzzle.cols).filter((rect) => {
      // exclude tiles covering another number
      for (let j = 0; j < game.puzzle.clues.length; j++) {
        if (j === clueIndex) continue;
        const cj = game.puzzle.clues[j];
        if (rectContainsCell(rect, cj.r, cj.c)) return false;
      }
      // exclude tiles overlapping another placed region
      for (let r = rect.r; r < rect.r + rect.h; r++)
        for (let c = rect.c; c < rect.c + rect.w; c++)
          if (game.owner[r][c] !== UNASSIGNED && game.owner[r][c] !== clueIndex) return false;
      return true;
    });
    if (!rects.length) { UI.toast("No room left for this number", "info"); return; }
    BoardUI.showCandidates(rects);
  }

  /* ── Hint / Check ──────────────────────────────────────────────────────── */
  function hint() {
    const h = nextHint(game.puzzle, game.owner);
    if (!h) { UI.toast("Every tile is already placed", "info"); return; }
    game.hintRect = h.rect;
    BoardUI.render();
    UI.toast("Try the " + game.puzzle.clues[h.clueIndex].n + " here", "ok");
    setTimeout(() => {
      if (game && game.hintRect === h.rect) { game.hintRect = null; BoardUI.render(); }
    }, 2600);
  }

  function check() {
    const res = checkAgainstSolution(game.puzzle, game.owner);
    if (res.consistent) {
      UI.toast("Looking good so far!", "ok");
      return;
    }
    game.conflictCells = res.conflicts;
    BoardUI.render();
    UI.toast(res.conflicts.length + " tile cell(s) conflict", "error");
    setTimeout(() => {
      if (game) { game.conflictCells = []; BoardUI.render(); }
    }, 2200);
  }

  /* ── Win ───────────────────────────────────────────────────────────────── */
  function checkWin() {
    if (!checkPartition(game.puzzle, game.owner).solved) return;
    game.won = true;
    stopTimer();
    const ms = elapsed();
    recordWin(game.tier.id, ms);
    clearGame();
    UI.setTimer(ms);
    const stats = loadStats()[game.tier.id] || {};
    const best = stats.bestMs != null ? UI.formatTime(stats.bestMs) : UI.formatTime(ms);
    const detail =
      `<b>${game.tier.name}</b> · ${UI.formatTime(ms)}` +
      (stats.bestMs != null && ms <= stats.bestMs ? " · new best!" : ` · best ${best}`);
    setTimeout(() => {
      UI.showWin(detail, {
        onNew: () => { UI.hideWin(); newGame(game.tier); },
        onLevels: () => { UI.hideWin(); toLevels(); },
      });
    }, 450);
  }

  function toLevels() {
    stopTimer();
    game = null;
    refreshStart();
    UI.showScreen("start");
  }

  /* ── Keyboard ──────────────────────────────────────────────────────────── */
  function selRect() {
    const cur = game.cursor, a = game.anchor;
    return {
      r: Math.min(a.r, cur.r), c: Math.min(a.c, cur.c),
      w: Math.abs(a.c - cur.c) + 1, h: Math.abs(a.r - cur.r) + 1,
    };
  }
  function onKey(e) {
    if (!game || game.won || $("screen-game").classList.contains("hidden")) return;
    const cur = game.cursor;
    const move = (dr, dc) => {
      cur.r = Math.max(0, Math.min(game.puzzle.rows - 1, cur.r + dr));
      cur.c = Math.max(0, Math.min(game.puzzle.cols - 1, cur.c + dc));
      if (!e.shiftKey) { game.anchor = { r: cur.r, c: cur.c }; BoardUI.clearPreview(); }
      else BoardUI.setPreview(selRect());
      BoardUI.render();
    };
    switch (e.key) {
      case "ArrowUp": e.preventDefault(); move(-1, 0); break;
      case "ArrowDown": e.preventDefault(); move(1, 0); break;
      case "ArrowLeft": e.preventDefault(); move(0, -1); break;
      case "ArrowRight": e.preventDefault(); move(0, 1); break;
      case "Enter":
        e.preventDefault();
        BoardUI.clearPreview();
        attemptRect(selRect());
        game.anchor = { r: cur.r, c: cur.c };
        break;
      case "Delete":
      case "Backspace":
        e.preventDefault(); eraseRegionAt(cur.r, cur.c); break;
      case "e": case "E":
        toggleErase(); break;
    }
  }

  function toggleErase() {
    const on = game.mode !== "erase";
    game.mode = on ? "erase" : "draw";
    BoardUI.setMode(game.mode);
    UI.setEraseActive(on);
  }

  /* ── Boot ──────────────────────────────────────────────────────────────── */
  function init() {
    refreshStart();
    UI.showScreen("start");

    $("btn-hint").onclick = hint;
    $("btn-check").onclick = check;
    $("btn-undo").onclick = undo;
    $("btn-erase").onclick = toggleErase;
    $("btn-new").onclick = () => { if (game) newGame(game.tier); };
    $("btn-back").onclick = () => { persist(); toLevels(); };
    $("btn-rules").onclick = UI.showRules;
    $("rules-close").onclick = UI.hideRules;

    document.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", () => { if (document.hidden) persist(); });

    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
