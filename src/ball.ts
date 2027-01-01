// A ball in three dimensions: it flies, curls, bounces, rolls, and hits what the game puts in its way.
// x and y lie on the ground, z goes up. The state is plain data and nothing here is random, so the same
// ball always does the same thing.
import { hyp, hyp3 } from './math';

export interface Ball {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Turning about the upright axis, which bends its way. Above 0 it bends to the right of where it goes, seen with y towards you. */
  spin: number;
  /** Who has it, or -1. A held ball does not move by itself. */
  held: number;
}
export interface BallRules {
  r: number;
  gravity: number;
  /** How much of its speed it keeps upwards when it hits the ground, and along it. */
  bounce: number;
  grip: number;
  /** What rolling costs it, in speed per second. */
  roll: number;
  /** Drag: speed lost per second for every unit of speed squared. */
  air: number;
  /** How strongly spin bends its way, and what share of the spin is lost per second. */
  curl: number;
  calm: number;
}
export type Solid = { id: string; bounce: number } & (
  /** A round bar from one end to the other: a post, a crossbar, a pole. */
  | { kind: 'bar'; ax: number; ay: number; az: number; bx: number; by: number; bz: number; r: number }
  /** A box: a backboard, or a net if it hardly bounces. */
  | { kind: 'box'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
  /** A level ring that a ball can fall through: a basket. `tube` is how thick its rim is. */
  | { kind: 'ring'; x: number; y: number; z: number; r: number; tube: number });
export interface Knock { id: string; speed: number }

export const newBall = (x = 0, y = 0, z = 0): Ball => ({ x, y, z, vx: 0, vy: 0, vz: 0, spin: 0, held: -1 });
export const speedOf = (b: Ball): number => hyp3(b.vx, b.vy, b.vz);

/** Moves the ball by `dt` seconds. Says what it hit; the ground is called 'ground'. */
export function stepBall(b: Ball, k: BallRules, solids: readonly Solid[], dt: number): Knock[] {
  if (b.held >= 0) return [];
  const hits: Knock[] = [];
  // It never moves further than half its size at once, so it can't pass through a post.
  const n = Math.max(1, Math.ceil((speedOf(b) * dt) / (k.r * 0.5)));
  const t = dt / n;
  for (let i = 0; i < n; i++) {
    const v = speedOf(b);
    const drag = Math.max(0, 1 - k.air * v * t);
    const bend = b.spin * k.curl * t;
    const c = Math.cos(bend);
    const s = Math.sin(bend);
    const vx = (b.vx * c - b.vy * s) * drag;
    b.vy = (b.vx * s + b.vy * c) * drag;
    b.vx = vx;
    b.vz *= drag;
    b.spin *= Math.max(0, 1 - k.calm * t);
    const lies = b.z <= k.r + 1e-3 && Math.abs(b.vz) < k.gravity * 0.06;
    if (lies) {
      b.z = k.r;
      b.vz = 0;
      const flat = hyp(b.vx, b.vy);
      const left = Math.max(0, flat - k.roll * t);
      if (flat > 0) { b.vx *= left / flat; b.vy *= left / flat; }
    } else b.vz -= k.gravity * t;
    b.x += b.vx * t;
    b.y += b.vy * t;
    b.z += b.vz * t;
    if (b.z < k.r) {
      b.z = k.r;
      if (b.vz < 0) {
        if (-b.vz > k.gravity * 0.06) hits.push({ id: 'ground', speed: -b.vz });
        b.vz *= -k.bounce;
        b.vx *= k.grip;
        b.vy *= k.grip;
        b.spin *= k.grip;
      }
    }
    for (const o of solids) {
      nearest(o, b);
      const dx = b.x - near.x;
      const dy = b.y - near.y;
      const dz = b.z - near.z;
      const d = hyp3(dx, dy, dz);
      const reach = k.r + near.r;
      if (d >= reach || d < 1e-6) continue;
      const nx = dx / d;
      const ny = dy / d;
      const nz = dz / d;
      b.x = near.x + nx * reach;
      b.y = near.y + ny * reach;
      b.z = near.z + nz * reach;
      const into = b.vx * nx + b.vy * ny + b.vz * nz;
      if (into >= 0) continue;
      hits.push({ id: o.id, speed: -into });
      b.vx -= (1 + o.bounce) * into * nx;
      b.vy -= (1 + o.bounce) * into * ny;
      b.vz -= (1 + o.bounce) * into * nz;
      // Something soft also takes the speed along it.
      if (o.bounce < 0.3) { const soft = 0.4 + o.bounce * 2; b.vx *= soft; b.vy *= soft; b.vz *= soft; }
    }
  }
  return hits;
}

/** The point of a solid's core that is closest to the ball, and how thick the solid is around it. One for all, because every ball asks every solid several times a step. */
const near = { x: 0, y: 0, z: 0, r: 0 };
function nearest(o: Solid, b: Ball): void {
  if (o.kind === 'bar') {
    const ux = o.bx - o.ax;
    const uy = o.by - o.ay;
    const uz = o.bz - o.az;
    const f = Math.max(0, Math.min(1, ((b.x - o.ax) * ux + (b.y - o.ay) * uy + (b.z - o.az) * uz) / (ux * ux + uy * uy + uz * uz || 1)));
    near.x = o.ax + ux * f;
    near.y = o.ay + uy * f;
    near.z = o.az + uz * f;
    near.r = o.r;
    return;
  }
  if (o.kind === 'box') {
    near.x = Math.max(o.x0, Math.min(o.x1, b.x));
    near.y = Math.max(o.y0, Math.min(o.y1, b.y));
    near.z = Math.max(o.z0, Math.min(o.z1, b.z));
    near.r = 0;
    return;
  }
  const d = hyp(b.x - o.x, b.y - o.y);
  const f = d > 1e-6 ? o.r / d : 0;
  near.x = d > 1e-6 ? o.x + (b.x - o.x) * f : o.x + o.r;
  near.y = o.y + (b.y - o.y) * f;
  near.z = o.z;
  near.r = o.tube;
}

/** Where the ball will be: one point every `every` steps, `count` of them. The ball itself is left alone. */
export function foresee(b: Ball, k: BallRules, solids: readonly Solid[], dt: number, count: number, every = 1): Ball[] {
  const c = { ...b, held: -1 };
  const out: Ball[] = [];
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < every; j++) stepBall(c, k, solids, dt);
    out.push({ ...c });
  }
  return out;
}

/** How to send a ball so that it is at `to` after `secs` seconds without touching the ground, drag and spin included. */
export function toss(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, secs: number, k: BallRules, spin = 0): { vx: number; vy: number; vz: number } {
  const v = { vx: (to.x - from.x) / secs, vy: (to.y - from.y) / secs, vz: (to.z - from.z) / secs + (k.gravity * secs) / 2 };
  const dt = 1 / 60;
  const n = Math.max(1, Math.round(secs / dt));
  const sky = k;
  for (let round = 0; round < 6; round++) {
    // Flown with the same steps as the real one, but over a ground that is out of the way.
    const b: Ball = { ...newBall(from.x, from.y, from.z), ...v, spin };
    for (let i = 0; i < n; i++) flySky(b, sky, dt);
    const ex = to.x - b.x;
    const ey = to.y - b.y;
    const ez = to.z - b.z;
    if (hyp3(ex, ey, ez) < 0.01) break;
    v.vx += ex / secs;
    v.vy += ey / secs;
    v.vz += ez / secs;
  }
  return v;
}
function flySky(b: Ball, k: BallRules, dt: number): void {
  const drag = Math.max(0, 1 - k.air * speedOf(b) * dt);
  const a = b.spin * k.curl * dt;
  [b.vx, b.vy] = [(b.vx * Math.cos(a) - b.vy * Math.sin(a)) * drag, (b.vx * Math.sin(a) + b.vy * Math.cos(a)) * drag];
  b.vz = b.vz * drag - k.gravity * dt;
  b.spin *= Math.max(0, 1 - k.calm * dt);
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
}

/** How fast a ball has to start rolling to get `far` and still have the speed `arrive`. */
export function rollFor(far: number, arrive: number, k: BallRules): number {
  // Both costs, rolling and drag, taken together: v dv/ds = -(roll + air v²).
  const e = Math.exp(2 * k.air * far);
  return Math.sqrt(((arrive * arrive + k.roll / k.air) * e) - k.roll / k.air);
}
/** How long it takes to roll that far when it starts with `speed`, or Infinity if it stops before. */
export function rollTime(far: number, speed: number, k: BallRules): number {
  let v = speed;
  let s = 0;
  let t = 0;
  while (s < far) { v -= (k.roll + k.air * v * v) / 60; if (v <= 0) return Infinity; s += v / 60; t += 1 / 60; }
  return t;
}
