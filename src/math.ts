export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

// `Math.hypot` keeps every number it is given and the one it gives back in memory of their own, and a game that asks it
// thousands of times a step makes the browser stop to clean up. These two leave nothing behind. They give what Chrome's
// gives to the very last digit, and the same in every browser, which `Math.hypot` does not.

/** @internal `Math.hypot(x, y)`. */
export function hyp(x: number, y: number): number {
  x = Math.abs(x); y = Math.abs(y);
  const m = Math.max(x, y);
  if (m === 0 || m === Infinity) return m;
  x /= m; y /= m;
  return Math.sqrt(x * x + y * y) * m;
}
/** @internal `Math.hypot(x, y, z)`. */
export function hyp3(x: number, y: number, z: number): number {
  x = Math.abs(x); y = Math.abs(y); z = Math.abs(z);
  const m = Math.max(x, y, z);
  if (m === 0 || m === Infinity) return m;
  x /= m; y /= m; z /= m;
  // Chrome carries along what was lost in rounding.
  const a = x * x, b = y * y, s = a + b, lost = s - a - b;
  return Math.sqrt(s + (z * z - lost)) * m;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return hyp(ax - bx, ay - by);
}

/** Distance from a point to the nearest point of an axis-aligned rectangle (0 when inside). */
export function rectDist(px: number, py: number, x: number, y: number, w: number, h: number): number {
  const dx = px < x ? x - px : px > x + w ? px - (x + w) : 0;
  const dy = py < y ? y - py : py > y + h ? py - (y + h) : 0;
  return hyp(dx, dy);
}

export function angDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
