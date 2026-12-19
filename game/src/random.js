// Deterministic randomness helpers for Skyline Rings.
//
// Two pieces: a seeded generator that arranges courses and traffic,
// plus a pure hash over ground cells. The hash keeps every farmland
// patch the same colour on every visit, so the world never needs a
// stored map of the terrain.

/**
 * Mulberry32: small, fast, and more than random enough to scatter
 * rings, clouds and other aircraft around the valley.
 */
export function makeRng(seedInput) {
  let state = (seedInput >>> 0) || 1;
  return function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let bits = state;
    bits = Math.imul(bits ^ (bits >>> 15), bits | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 0x100000000;
  };
}

/**
 * Maps one ground cell to a value in [0, 1). Depends only on the
 * cell coordinates, which is why a field never changes colour.
 */
export function hashCell(cellX, cellZ) {
  let blend =
    Math.imul(cellX | 0, 374761393) ^ Math.imul(cellZ | 0, 668265263);
  blend = Math.imul(blend ^ (blend >>> 13), 1274126177);
  return ((blend ^ (blend >>> 16)) >>> 0) / 0x100000000;
}

/**
 * Smooth 1-D value noise over the cell hash; river bends and the
 * rolling hill silhouettes both sample this curve.
 */
export function noise1(at, lane = 0) {
  const base = Math.floor(at);
  const part = at - base;
  const lo = hashCell(base, lane);
  const hi = hashCell(base + 1, lane);
  const ease = part * part * (3 - 2 * part);
  return lo + (hi - lo) * ease;
}

/** Pins a value inside a closed interval; used across the game. */
export function clamp(value, floor, ceil) {
  if (value < floor) return floor;
  return value > ceil ? ceil : value;
}

/** Linear interpolation between two numbers. */
export function lerp(start, end, t) {
  return start + (end - start) * t;
}
