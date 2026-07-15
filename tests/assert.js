/*
 * assert.js — the whole test framework. Portfolio games run headless tests with
 * plain `node tests/<file>.js`, no dependencies. Each test file builds a runner
 * with makeRunner(), registers checks, and calls runner.done() which exits
 * non-zero if anything failed (so CI / a shell loop can gate on it).
 */

function makeRunner(suiteName) {
  let passed = 0;
  let failed = 0;
  const failures = [];

  function record(ok, message) {
    if (ok) {
      passed++;
    } else {
      failed++;
      failures.push(message);
      console.error("  ✗ " + message);
    }
  }

  return {
    ok(cond, message) {
      record(!!cond, message);
    },
    equal(actual, expected, message) {
      record(
        actual === expected,
        `${message} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    },
    deepEqual(actual, expected, message) {
      const a = JSON.stringify(actual);
      const e = JSON.stringify(expected);
      record(a === e, `${message} — expected ${e}, got ${a}`);
    },
    done() {
      const total = passed + failed;
      if (failed === 0) {
        console.log(`✓ ${suiteName}: ${passed}/${total} passed`);
      } else {
        console.error(`✗ ${suiteName}: ${failed}/${total} FAILED`);
        process.exitCode = 1;
      }
    },
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { makeRunner };
}
