/*
 * rng.js — a tiny seeded PRNG (mulberry32) plus a well-mixed string hash.
 *
 * Shikaku uses difficulty tiers rather than a numbered campaign, so puzzles are
 * generated from a fresh random seed each "New game". A seeded PRNG is still
 * handy for reproducible tests and possible future shared/daily puzzles — and
 * the hash carries a proper avalanche finalizer so that, if we ever key on
 * short similar strings, they don't collide the way a naive djb2 hash would.
 */

/** mulberry32 — fast, decent-quality 32-bit PRNG. Returns a () => [0,1) fn. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bit string hash with a Murmur-style avalanche finalizer (applied twice). */
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Finalizer — diffuse the low bits so trailing-digit-only strings don't stay
  // near-linear.
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A random 32-bit seed from the current time + Math.random (for New game). */
function randomSeed() {
  return (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0;
}

/** Integer in [min, max] inclusive from rng. */
function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** A random element of arr. */
function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { mulberry32, hashString, randomSeed, randInt, pick };
}
