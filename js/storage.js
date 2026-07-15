/*
 * storage.js — localStorage persistence, namespaced under "shikaku.*":
 *   shikaku.save      in-progress game (puzzle, player owner grid, elapsed)
 *   shikaku.stats     per-tier { played, solved, bestMs, totalMs }
 *   shikaku.settings  { dark, sound }
 * All reads are defensive: corrupt/absent data returns a sane default.
 */

const SAVE_KEY = "shikaku.save";
const STATS_KEY = "shikaku.stats";
const SETTINGS_KEY = "shikaku.settings";

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    /* quota / private mode — ignore */
  }
}

/* ── In-progress game ──────────────────────────────────────────────────────── */
function saveGame(state) {
  writeJSON(SAVE_KEY, state);
}
function loadGame() {
  return readJSON(SAVE_KEY, null);
}
function clearGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (e) {}
}

/* ── Stats (per tier id) ───────────────────────────────────────────────────── */
function loadStats() {
  return readJSON(STATS_KEY, {});
}
function recordPlayed(tierId) {
  const stats = loadStats();
  const s = stats[tierId] || { played: 0, solved: 0, bestMs: null, totalMs: 0 };
  s.played++;
  stats[tierId] = s;
  writeJSON(STATS_KEY, stats);
}
function recordWin(tierId, ms) {
  const stats = loadStats();
  const s = stats[tierId] || { played: 0, solved: 0, bestMs: null, totalMs: 0 };
  s.solved++;
  s.totalMs += ms;
  if (s.bestMs === null || ms < s.bestMs) s.bestMs = ms;
  stats[tierId] = s;
  writeJSON(STATS_KEY, stats);
}

/* ── Settings ──────────────────────────────────────────────────────────────── */
function loadSettings() {
  return readJSON(SETTINGS_KEY, { dark: false, sound: true });
}
function saveSettings(settings) {
  writeJSON(SETTINGS_KEY, settings);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    saveGame, loadGame, clearGame,
    loadStats, recordPlayed, recordWin,
    loadSettings, saveSettings,
  };
}
