// Flat things in each other's way: what overlaps, what stops a walker, what a shot hits first.
// Any length will do as the unit. Nothing is random and nothing is kept, so the same call always gives the same answer.

/** Something round. (x, y) is its middle. */
export interface Disc { x: number; y: number; r: number }
/**
 * Something square, from its upper left corner. With `y2`, the height of its right end, its top is a slope, which
 * only shots and `moveBody` know of. Without `h` it is a mere ledge and in nobody's way here, and so is what is `gone`.
 */
export interface Box { x: number; y: number; w: number; h?: number; y2?: number; gone?: boolean }
/** `at` is how far along the way it was, 0 to 1. (x, y) is where the middle of the shot was then, (nx, ny) points away from what it hit. */
export interface Hit<T> { what: T; at: number; x: number; y: number; nx: number; ny: number }

const round = (a: Disc | Box): a is Disc => 'r' in a;
const into = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** Whether two things overlap. Those that only touch do not. */
export function touches(a: Disc | Box, b: Disc | Box): boolean {
  if (round(a)) {
    if (round(b)) return square(a.x - b.x, a.y - b.y) < (a.r + b.r) ** 2;
    return !b.gone && b.h !== undefined && square(a.x - into(a.x, b.x, b.x + b.w), a.y - into(a.y, b.y, b.y + b.h)) < a.r ** 2;
  }
  if (round(b)) return touches(b, a);
  return !a.gone && !b.gone && a.h !== undefined && b.h !== undefined && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
const square = (x: number, y: number): number => x * x + y * y;

/** Moves something round out of the walls it is in. Tells which ones they were. */
export function pushOut<T extends Disc | Box>(p: { x: number; y: number }, r: number, walls: readonly T[]): T[] {
  const met: T[] = [];
  settle(p, r, walls, met);
  return met;
}

/** False if there is no room for it. The deepest wall comes first, so that nobody trips where two walls meet. */
function settle<T extends Disc | Box>(p: { x: number; y: number }, r: number, walls: readonly T[], met: T[]): boolean {
  for (let n = 0; ; n++) {
    let most = r * 1e-6, wall: T | null = null, ux = 0, uy = 0;
    for (const w of walls) {
      let dx: number, dy: number, deep: number;
      if (round(w)) {
        dx = p.x - w.x; dy = p.y - w.y;
        const d = Math.sqrt(square(dx, dy));
        deep = w.r + r - d;
        if (d > 0) { dx /= d; dy /= d; } else dx = 1;
      } else {
        if (w.gone || w.h === undefined || p.x <= w.x - r || p.x >= w.x + w.w + r || p.y <= w.y - r || p.y >= w.y + w.h + r) continue;
        dx = p.x - into(p.x, w.x, w.x + w.w); dy = p.y - into(p.y, w.y, w.y + w.h);
        const d = Math.sqrt(square(dx, dy));
        if (d > 0) { deep = r - d; dx /= d; dy /= d; } else {
          // Its middle is inside: out by the nearest side.
          const left = p.x - w.x, right = w.x + w.w - p.x, up = p.y - w.y, down = w.y + w.h - p.y, least = Math.min(left, right, up, down);
          deep = least + r;
          dx = least === left ? -1 : least === right ? 1 : 0;
          dy = dx ? 0 : least === up ? -1 : 1;
        }
      }
      if (deep > most) { most = deep; wall = w; ux = dx; uy = dy; }
    }
    if (!wall) return true;
    if (!met.includes(wall)) met.push(wall);
    if (n === 8) return false;
    p.x += ux * most;
    p.y += uy * most;
  }
}

/**
 * Walks something round by (dx, dy), seen from above. It slides along walls and round corners, and never gets
 * through a wall, however thin the wall and fast the walker. Tells which walls it met.
 */
export function moveRound<T extends Disc | Box>(p: { x: number; y: number }, r: number, dx: number, dy: number, walls: readonly T[]): T[] {
  const met: T[] = [];
  // A wall may have moved onto it, and then it has to get out first.
  const free = settle(p, r, walls, met);
  const far = Math.sqrt(square(dx, dy));
  const n = far > 0 ? Math.ceil(far / Math.max(r / 2, far / 1000)) : 0;
  for (let i = 0; i < n; i++) {
    const { x, y } = p;
    p.x += dx / n;
    p.y += dy / n;
    if (!free || (settle(p, r, walls, met) && !(met.length && firstHit(x, y, p.x, p.y, 0, walls)))) continue;
    // No room there, as where two walls come together.
    p.x = x;
    p.y = y;
    break;
  }
  return met;
}

/**
 * Everything that something of radius `r` meets on its straight way from (x0, y0) to (x1, y1), the nearest
 * first: for a beam, or a shot that goes through. What it is in from the start has `at` 0.
 */
export function allHits<T extends Disc | Box>(x0: number, y0: number, x1: number, y1: number, r: number, all: readonly T[]): Hit<T>[] {
  const out: Hit<T>[] = [];
  for (const what of all) { const h = meet(x0, y0, x1 - x0, y1 - y0, r, what); if (h) out.push(h); }
  return out.sort((a, b) => a.at - b.at);
}
/** The first of them, or null. Fast shots do not pass through thin things. `skip` says what does not count. */
export function firstHit<T extends Disc | Box>(x0: number, y0: number, x1: number, y1: number, r: number, all: readonly T[], skip?: (what: T) => boolean): Hit<T> | null {
  let best: Hit<T> | null = null;
  for (const what of all) {
    const h = meet(x0, y0, x1 - x0, y1 - y0, r, what);
    if (h && (!best || h.at < best.at) && !skip?.(what)) best = h;
  }
  return best;
}

function meet<T extends Disc | Box>(x: number, y: number, dx: number, dy: number, r: number, what: T): Hit<T> | null {
  if (round(what)) return meetDisc(x, y, dx, dy, what.x, what.y, what.r + r, what);
  const { x: left, w, h } = what;
  if (what.gone || h === undefined) return null;
  const right = left + w, low = what.y + h, y2 = what.y2 ?? what.y, top = Math.min(what.y, y2);
  if (Math.max(x, x + dx) < left - r || Math.min(x, x + dx) > right + r || Math.max(y, y + dy) < top - r || Math.min(y, y + dy) > low + r) return null;
  // Each side in turn: how far outside of it the way begins, and how fast it comes nearer.
  const long = Math.sqrt(square(w, y2 - what.y)), sx = (y2 - what.y) / long, sy = -w / long;
  let from = -Infinity, to = 1, near = -Infinity, nx = 0, ny = 0;
  for (let i = 0; i < 4; i++) {
    const ax = i === 0 ? -1 : i === 1 ? 1 : i === 3 ? sx : 0, ay = i === 2 ? 1 : i === 3 ? sy : 0;
    const out = ax * (x - (i === 1 ? right : left)) + ay * (y - (i === 2 ? low : what.y)) - r, go = ax * dx + ay * dy;
    if (out >= 0 && go >= 0) return null;
    if (go < 0 && out >= 0) { if (-out / go > from) { from = -out / go; nx = ax; ny = ay; } }
    else if (go > 0) to = Math.min(to, -out / go);
    // It begins inside: the side it is nearest to is the one it came in by.
    if (from < 0 && out > near) { near = out; nx = ax; ny = ay; }
  }
  if (from > to) return null;
  const at = Math.max(0, from), hx = x + dx * at, hy = y + dy * at;
  if (r > 0 && y2 === what.y && (hx < left || hx > right) && (hy < top || hy > low)) return meetDisc(x, y, dx, dy, hx < left ? left : right, hy < top ? top : low, r, what);
  return { what, at, x: hx, y: hy, nx, ny };
}

function meetDisc<T>(x: number, y: number, dx: number, dy: number, cx: number, cy: number, r: number, what: T): Hit<T> | null {
  const fx = x - cx, fy = y - cy, a = square(dx, dy), b = fx * dx + fy * dy, c = square(fx, fy) - r * r;
  let at = 0;
  if (c >= 0) {
    const q = b * b - a * c;
    if (b >= 0 || q < 0) return null;
    at = (-b - Math.sqrt(q)) / a;
    if (at > 1) return null;
  }
  const hx = x + dx * at, hy = y + dy * at, d = Math.sqrt(square(hx - cx, hy - cy));
  return { what, at, x: hx, y: hy, nx: d > 0 ? (hx - cx) / d : 0, ny: d > 0 ? (hy - cy) / d : -1 };
}
