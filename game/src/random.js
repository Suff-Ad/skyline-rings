// Repeatable randomness for Skyline Rings.
//
// Two tools live here: a seeded stream that lays out courses and air
// traffic, and a stateless hash over grid cells. The hash is what lets
// the farmland patchwork keep its colours from one visit to the next
// without the game ever storing a map of the ground.

/**
 * Mulberry32 stream. Tiny and quick, and plenty good enough for
 * placing rings, clouds and traffic.
 */
export function makeRng(seedValue) {
  let cursor = (seedValue >>> 0) || 1;
  return function draw() {
    cursor = (cursor + 0x6d2b79f5) >>> 0;
    let word = cursor;
    word = Math.imul(word ^ (word >>> 15), word | 1);
    word ^= word + Math.imul(word ^ (word >>> 7), word | 61);
    return ((word ^ (word >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Hash of one ground cell into [0, 1). Pure function of the cell
 * coordinates, so a given field always paints the same colour.
 */
export function hashCell(col, row) {
  let mixed =
    Math.imul(col | 0, 374761393) ^ Math.imul(row | 0, 668265263);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
}

/**
 * Smooth one-dimensional value noise built on the cell hash. River
 * bends and rolling hill profiles sample this curve.
 */
export function noise1(position, channel = 0) {
  const whole = Math.floor(position);
  const frac = position - whole;
  const left = hashCell(whole, channel);
  const right = hashCell(whole + 1, channel);
  const blend = frac * frac * (3 - 2 * frac);
  return left + (right - left) * blend;
}

/** Keep a number inside a closed range. Used all over the game. */
export function clamp(input, low, high) {
  if (input < low) return low;
  if (input > high) return high;
  return input;
}

/** Straight-line blend between two numbers. */
export function lerp(from, to, amount) {
  return from + (to - from) * amount;
}
