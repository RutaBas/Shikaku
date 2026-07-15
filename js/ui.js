/*
 * ui.js — view helpers for the chrome around the board: start screen, HUD,
 * toasts, win overlay, rules modal. Pure DOM; all game logic lives in main.js.
 */

const UI = (function () {
  const $ = (id) => document.getElementById(id);
  let toastTimer = null;

  function formatTime(ms) {
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, "0")}`;
  }

  function showScreen(name) {
    $("screen-start").classList.toggle("hidden", name !== "start");
    $("screen-game").classList.toggle("hidden", name !== "game");
  }

  /* Start screen: a button per tier + optional Continue. */
  function buildStartScreen(tiers, stats, hasSave, handlers) {
    const list = $("tier-list");
    list.innerHTML = "";
    tiers.forEach((tier, i) => {
      const s = stats[tier.id];
      const btn = document.createElement("button");
      btn.className = "btn tier";
      const best = s && s.bestMs != null ? ` · best ${formatTime(s.bestMs)}` : "";
      const solved = s && s.solved ? ` · ${s.solved} solved` : "";
      btn.innerHTML =
        `<span class="tier-rank">${i + 1}</span>` +
        `<span class="tier-body"><span class="tier-name">${tier.name}</span>` +
        `<span class="tier-blurb">${tier.blurb}${best}${solved}</span></span>`;
      btn.addEventListener("click", () => handlers.onPick(tier));
      list.appendChild(btn);
    });

    const cont = $("continue-btn");
    cont.classList.toggle("hidden", !hasSave);
    cont.onclick = handlers.onContinue;
    $("start-rules").onclick = showRules;
  }

  function setTitle(name) { $("game-title").textContent = name; }
  function setTimer(ms) { $("timer").textContent = formatTime(ms); }

  function setProgress(done, total) {
    $("progress-text").textContent = `${done} / ${total} tiles`;
    const pct = total ? Math.round((done / total) * 100) : 0;
    $("progress-bar").firstElementChild.style.width = pct + "%";
  }

  function toast(msg, kind) {
    const el = $("toast");
    el.textContent = msg;
    el.className = "toast " + (kind || "info");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 1900);
  }

  function setEraseActive(on) {
    const b = $("btn-erase");
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  }

  function showWin(detail, handlers) {
    $("win-detail").innerHTML = detail;
    $("win-new").onclick = handlers.onNew;
    $("win-levels").onclick = handlers.onLevels;
    $("win-overlay").classList.remove("hidden");
  }
  function hideWin() { $("win-overlay").classList.add("hidden"); }

  function showRules() { $("rules-modal").classList.remove("hidden"); }
  function hideRules() { $("rules-modal").classList.add("hidden"); }

  return {
    formatTime, showScreen, buildStartScreen, setTitle, setTimer,
    setProgress, toast, setEraseActive, showWin, hideWin, showRules, hideRules,
  };
})();
