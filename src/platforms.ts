// Ground seen from the side: blocks, ledges to jump up through, slopes, and platforms that travel or sink.
// Everything is plain data, so a game can save it, send it and repeat it. x goes right and y goes down.

export interface Platform {
  /** The left end of its top. */
  x: number;
  y: number;
  w: number;
  /** A block that is this deep below `y` and solid from all sides. Without it, it is a ledge, which only holds what comes down on it. */
  h?: number;
  /** The height of the right end, if the top is a slope. */
  y2?: number;
  /** Travels by (dx, dy) and back again in `secs` seconds. `from` is where on that round it begins, 0 to 1. */
  path?: { dx: number; dy: number; secs: number; from?: number };
  /** Goes down by up to `by` while something stands on it, at `speed` a second, and comes back up at `back`. */
  sink?: { by: number; speed: number; back: number };
  /** Broken, or not there for now. It keeps its place in the list, which is how a body knows what it stands on. */
  gone?: boolean;
  // Kept by stepPlatforms and moveBody.
  /** How far it is from where it was put, how much of that is sinking, and how far it went in the last step. */
  ox?: number;
  oy?: number;
  sunk?: number;
  mx?: number;
  my?: number;
  /** Whether something stands on it. */
  load?: boolean;
}

/** Whoever walks and jumps there. (x, y) is between the feet. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  /** Which platform it stands on, by its place in the list, or -1. */
  on: number;
  /** The ledge it is letting itself fall through, or -1. */
  drop: number;
  /** For how many seconds it has not stood on anything. After a jump it is 1 or more, so that `air < 0.1` allows a jump just after an edge, but not a second one. */
  air: number;
}
export interface Falling {
  gravity: number;
  /** The fastest it falls. */
  fall: number;
  /** Edges as high as this are walked up and down without a jump. */
  step?: number;
}
export interface Bump {
  /** The side on which a block stopped it: -1 left, 1 right, 0 none. */
  side: number;
  /** Whether its head hit something. */
  head: boolean;
  /** How fast it was when it landed in this step, or 0. */
  landed: number;
  /** Whether it is caught between blocks, one of which moves. What becomes of it is up to the game. */
  crushed: boolean;
}

export const newBody = (x: number, y: number, w: number, h: number): Body => ({ x, y, vx: 0, vy: 0, w, h, on: -1, drop: -1, air: 1 });

/** How high the top of a platform is at `x`. */
export const topAt = (p: Platform, x: number): number =>
  p.y2 === undefined ? p.y : p.y + (p.y2 - p.y) * Math.max(0, Math.min(1, (x - p.x) / p.w));

const slopes = (p: Platform): boolean => p.y2 !== undefined && p.y2 !== p.y;
const steep = (p: Platform): number => Math.abs((p.y2 ?? p.y) - p.y) / p.w;
/** Whether someone at `x` with that much to each side has something of it below or above. */
const over = (p: Platform, x: number, half: number): boolean => !p.gone && x > p.x - half && x < p.x + p.w + half;

/** Moves the platforms that travel or sink. Call it once a step, before the bodies move. `time` is in seconds. */
export function stepPlatforms(all: readonly Platform[], time: number, dt: number): void {
  for (const p of all) {
    if (!p.path && !p.sink) continue;
    let k = 0;
    if (p.path) {
      // Slower at both ends. No sine, which browsers do not all work out alike.
      const at = time / p.path.secs + (p.path.from ?? 0), u = 1 - Math.abs(2 * (at - Math.floor(at)) - 1);
      k = u * u * (3 - 2 * u);
    }
    if (p.sink) p.sunk = p.load ? Math.min(p.sink.by, (p.sunk ?? 0) + p.sink.speed * dt) : Math.max(0, (p.sunk ?? 0) - p.sink.back * dt);
    const ox = p.path ? p.path.dx * k : 0, oy = (p.path ? p.path.dy * k : 0) + (p.sunk ?? 0);
    p.mx = ox - (p.ox ?? 0);
    p.my = oy - (p.oy ?? 0);
    p.ox = ox;
    p.oy = oy;
    p.x += p.mx;
    p.y += p.my;
    if (p.y2 !== undefined) p.y2 += p.my;
    p.load = false;
  }
}

/** Lets a body fall through the ledge it stands on. False if it stands on none, or on a block. */
export function letGo(all: readonly Platform[], b: Body): boolean {
  if (b.on < 0 || all[b.on].h !== undefined) return false;
  b.drop = b.on;
  b.on = -1;
  b.air = 1;
  return true;
}

/**
 * One step of a body: it goes along with what it stands on, walks by `vx`, falls, lands, and is stopped by
 * blocks. To jump, give it a `vy` below 0 before. `all` must keep its order for as long as someone stands on it.
 */
export function moveBody(all: readonly Platform[], b: Body, dt: number, how: Falling): Bump {
  const t: Bump = { side: 0, head: false, landed: 0, crushed: false };
  const half = b.w / 2, tiny = b.w * 1e-6, near = b.h * 0.01, step = Math.max(near, how.step ?? 0);
  let wasX = b.x, wasY = b.y;
  const beganX = b.x, beganY = b.y;
  let goX = b.vx * dt;
  if (b.vy < 0) b.air = Math.max(1, b.air);
  if (b.on >= 0) {
    goX += all[b.on].mx ?? 0;
    b.y += all[b.on].my ?? 0;
    if (b.vy < 0) b.on = -1;
  }

  // ---- to the side ---------------------------------------------------------------------------
  // Never by more than half its width at once, so that it can't pass through a block.
  const n = Math.max(1, Math.ceil(Math.abs(goX) / half));
  let sides = 0;
  for (let i = 0; i < n; i++) {
    b.x += goX / n;
    for (let pass = 0; pass < 2; pass++) for (const p of all) {
      if (p.h === undefined || !over(p, b.x, half - tiny)) continue;
      const mx = i ? 0 : p.mx ?? 0, my = i ? 0 : p.my ?? 0, top = topAt(p, b.x), low = p.y + p.h;
      if (top >= b.y - near || low <= b.y - b.h + near) continue;
      // It came up to the top from beside or above it, as on a slope, a step or a lift.
      if (topAt(p, wasX + mx) - my >= wasY - (b.on >= 0 ? step : near) && !roofed(all, b, top, step)) { if (b.on < 0) b.y = top; continue; }
      if (led(all, b, p, wasX, b.y)) continue;
      const right = wasX >= p.x - mx + p.w + half - tiny, left = wasX <= p.x - mx - half + tiny;
      if (!left && !right && low - my <= wasY - b.h + near) {
        // It came from above.
        if (b.on >= 0) t.crushed = true;
        else { b.y = low + b.h; b.vy = Math.max(0, b.vy); t.head = true; }
        continue;
      }
      const side = left || (!right && b.x < p.x + p.w / 2) ? 1 : -1;
      const to = side > 0 ? p.x - half : p.x + p.w + half;
      // Deep inside there is no telling which way is out.
      if (!left && !right && Math.abs(to - b.x) > b.w) { t.crushed = true; continue; }
      b.x = to;
      sides |= side > 0 ? 1 : 2;
      t.side = side;
      if (b.vx * side > 0) b.vx = 0;
      if (goX * side > 0) goX = 0;
    }
    if (b.on >= 0) follow(all, b, wasX, wasY, half, step, t, !i);
    wasX = b.x;
    wasY = b.y;
    if (!goX) break;
  }
  if (sides === 3) t.crushed = true;

  if (b.on >= 0) {
    b.vy = b.air = 0;
    all[b.on].load = true;
    return t;
  }

  // ---- up and down ---------------------------------------------------------------------------
  b.air += dt;
  b.vy = Math.min(how.fall, b.vy + how.gravity * dt);
  const from = b.y;
  b.y += b.vy * dt;
  const past = b.drop < 0 ? Infinity : topAt(all[b.drop], b.x);
  if (b.drop >= 0 && (b.y > past + b.h / 2 || !over(all[b.drop], b.x, half))) b.drop = -1;
  if (b.vy < 0) {
    for (const p of all) {
      if (p.h === undefined || !over(p, b.x, half - tiny)) continue;
      const low = p.y + p.h;
      if (from - b.h >= low - near && b.y - b.h < low) { b.y = low + b.h; b.vy = 0; t.head = true; }
    }
    return t;
  }
  let best = -1, high = Infinity;
  for (let i = 0; i < all.length; i++) {
    const p = all[i];
    if (!over(p, b.x, half - tiny)) continue;
    const top = topAt(p, b.x);
    // One that goes on beside the ledge it lets go of does not hold it either.
    if (b.drop >= 0 && p.h === undefined && Math.abs(top - past) <= near) continue;
    // Where it began, seen from the platform, which may have moved as well.
    if (beganY > topAt(p, beganX + (p.mx ?? 0)) - (p.my ?? 0) + near || b.y < top || top >= high) continue;
    best = i;
    high = top;
  }
  if (best >= 0) {
    t.landed = b.vy;
    b.on = best;
    b.y = high;
    b.vy = b.air = 0;
    b.drop = -1;
    all[best].load = true;
  }
  return t;
}

/** Whether a block leaves no room to stand at that height. One more step up is no hindrance. */
function roofed(all: readonly Platform[], b: Body, y: number, step: number): boolean {
  const near = b.h * 0.01, half = (b.w / 2) * (1 - 2e-6);
  return all.some((p) => p.h !== undefined && over(p, b.x, half) && p.y + p.h > y - b.h + near && topAt(p, b.x) < y - step - near && !led(all, b, p, b.x, y));
}

/** Whether a slope under the feet, which are `y` high at `x`, leads up to the top of this block, which is then not in the way. */
function led(all: readonly Platform[], b: Body, to: Platform, x: number, y: number): boolean {
  const near = b.h * 0.01;
  return all.some((p) => p !== to && slopes(p) && (over(p, b.x, 0) || over(p, x, 0)) && y <= topAt(p, x) + near && join(p, to, near));
}
/** Whether one goes on where the other ends. */
function join(p: Platform, q: Platform, near: number): boolean {
  const a = Math.max(p.x, q.x), z = Math.min(p.x + p.w, q.x + q.w);
  return a <= z + near && [a, z].some((x) => Math.abs(topAt(p, x) - topAt(q, x)) <= near);
}

/** Puts the feet of a walker on the ground, up and down slopes and steps, or finds that there is none. */
function follow(all: readonly Platform[], b: Body, wasX: number, wasY: number, half: number, step: number, t: Bump, first: boolean): void {
  const near = b.h * 0.01, tiny = b.w * 1e-6, now = all[b.on];
  let slope = -1, flat = -1, tip = -1;
  const higher = (i: number, than: number): number => (than < 0 || topAt(all[i], b.x) < topAt(all[than], b.x) ? i : than);
  all.forEach((p, i) => {
    if (!over(p, b.x, half - tiny)) return;
    // In reach is what was level with the feet or a step away, and where the slope goes on.
    const was = first ? topAt(p, wasX + (p.mx ?? 0)) - (p.my ?? 0) : topAt(p, wasX);
    if (i !== b.on && Math.abs(was - wasY) > (p.h === undefined ? near : step) && !(join(p, now, near) && Math.abs(topAt(p, b.x) - b.y) <= Math.abs(b.x - wasX) * (steep(p) + steep(now)) + near)) return;
    if (!slopes(p)) flat = higher(i, flat);
    else if (p.x <= b.x && b.x <= p.x + p.w) slope = higher(i, slope);
    else tip = higher(i, tip);
  });
  let to = slope;
  // Beside a slope that leads there, a flat top only counts once the middle of the body is over it.
  if (flat >= 0 && (slope < 0 || (topAt(all[flat], b.x) < topAt(all[slope], b.x) && !join(all[slope], all[flat], near)))) to = flat;
  if (to < 0) to = tip;
  if (to < 0) { b.on = -1; return; }
  const y = topAt(all[to], b.x);
  if (y < b.y - tiny && b.x !== wasX && roofed(all, b, y, step)) {
    // The way up ends under a ceiling.
    t.side = b.x > wasX ? 1 : -1;
    b.x = wasX;
    if (b.vx * t.side > 0) b.vx = 0;
    return;
  }
  b.on = to;
  b.y = y;
}
