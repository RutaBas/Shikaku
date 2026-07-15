/*
 * test-generator.js — KEY VERIFICATION POINT 4.
 * A small batch per tier: every generated puzzle must be uniquely solvable, its
 * graded tier must fall in the level's accepted band, its clue areas must sum
 * to the grid area, and its stored solution must pass the validity checker.
 * Run with:  node tests/test-generator.js
 */

const { makeRunner } = require("./assert.js");
const { TIERS } = require("../js/difficulty.js");
const { generatePuzzle } = require("../js/generator.js");
const { hasUniqueSolution, gradeTier } = require("../js/solver.js");
const { checkPartition } = require("../js/board.js");
const { mulberry32 } = require("../js/rng.js");

const t = makeRunner("generator");

const BATCH = 8; // per tier — kept small so the suite stays fast

for (const cfg of TIERS) {
  let failures = 0;
  for (let i = 0; i < BATCH; i++) {
    const rng = mulberry32((0x85ebca6b * (i + 3)) ^ (cfg.id.length * 0xc2b2ae35));
    const res = generatePuzzle(cfg, rng, { maxAttempts: 800 });
    if (!res) {
      failures++;
      continue;
    }
    const unique = hasUniqueSolution(res.puzzle);
    const tier = gradeTier(res.puzzle);
    const areaSum = res.puzzle.clues.reduce((s, cl) => s + cl.n, 0);
    const covers = areaSum === cfg.rows * cfg.cols;
    const solverOk = checkPartition(res.puzzle, res.solution).solved;
    if (!(unique && cfg.acceptTiers.includes(tier) && covers && solverOk)) failures++;
  }
  t.equal(failures, 0, `${cfg.name}: ${BATCH} puzzles all unique, in-band, fully covering & valid`);
}

t.done();
