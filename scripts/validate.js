/*
 * validate.js — batch-validate the whole Mosaic difficulty curve.
 * For each tier, generate N puzzles and confirm every one is uniquely solvable
 * and lands in the tier's accepted difficulty band, reporting success rate,
 * average attempts, and timing. Exits non-zero if any tier can't produce.
 *
 * Run with:  node scripts/validate.js [N]
 */

const { TIERS } = require("../js/difficulty.js");
const { generatePuzzle } = require("../js/generator.js");
const { hasUniqueSolution, gradeTier } = require("../js/solver.js");
const { mulberry32 } = require("../js/rng.js");

const N = parseInt(process.argv[2], 10) || 30;

let anyFailed = false;
console.log(`Validating ${N} puzzles per tier\n`);
console.log(
  "tier            size    accept    ok    fail   tierdist            avgTry   avgMs"
);
console.log("-".repeat(86));

for (const cfg of TIERS) {
  let ok = 0;
  let fail = 0;
  let totalAttempts = 0;
  const tierDist = {};
  const start = Date.now();

  for (let i = 0; i < N; i++) {
    // Distinct seed per sample.
    const rng = mulberry32((0x9e3779b1 * (i + 1)) ^ (cfg.id.length * 2654435761));
    const res = generatePuzzle(cfg, rng, { maxAttempts: 800 });
    if (!res) {
      fail++;
      continue;
    }
    // Independent re-verification (don't trust the generator's own word).
    const unique = hasUniqueSolution(res.puzzle);
    const tier = gradeTier(res.puzzle);
    const inBand = cfg.acceptTiers.includes(tier);
    const areaSum = res.puzzle.clues.reduce((s, cl) => s + cl.n, 0);
    const covers = areaSum === cfg.rows * cfg.cols;
    if (unique && inBand && covers) {
      ok++;
      totalAttempts += res.attempts;
      tierDist[tier] = (tierDist[tier] || 0) + 1;
    } else {
      fail++;
    }
  }

  const ms = Date.now() - start;
  const avgTry = ok ? (totalAttempts / ok).toFixed(1) : "-";
  const avgMs = (ms / N).toFixed(1);
  const dist = Object.keys(tierDist)
    .sort()
    .map((k) => `T${k}:${tierDist[k]}`)
    .join(" ");
  const size = `${cfg.rows}x${cfg.cols}`;
  const acc = "[" + cfg.acceptTiers.join(",") + "]";
  console.log(
    `${cfg.name.padEnd(15)} ${size.padEnd(7)} ${acc.padEnd(9)} ${String(ok).padStart(3)}   ${String(fail).padStart(4)}   ${dist.padEnd(18)} ${avgTry.padStart(6)}   ${avgMs.padStart(6)}`
  );
  if (fail > 0) anyFailed = true;
}

console.log("-".repeat(86));
if (anyFailed) {
  console.error("\n✗ Some tiers failed to generate reliably.");
  process.exitCode = 1;
} else {
  console.log("\n✓ All tiers generated unique, correctly-graded puzzles.");
}
