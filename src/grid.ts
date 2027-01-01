import { hyp, hyp3 } from './math';

/** How far it is to a goal from every cell, counted in fifths of a cell. */
export interface Way {
  readonly far: Uint16Array;
  /** Whether it has been worked out once. Until then some cells still say `NO_WAY`. */
  readonly done: boolean;
}
export const NO_WAY = 65535;

/** `stale` is one that the ground has changed under since its work began. */
interface Task { far: Uint16Array; done: boolean; goal: number; stale: boolean; used: number }

/**
 * Ground made of cells, each as high as what stands on it: 0 is open, `Infinity` nobody ever gets
 * over. It answers where one can stand, how far a shot goes and which way leads where. The height
 * of a cell may change at any time, and the ways follow by themselves, a part of the work per step,
 * always the same part, so that two machines that run the same rules stay the same. Until a way is
 * worked out anew, the old one goes on being used, so nobody stops because a wall fell somewhere.
 *
 * x goes right, z towards the camera, y up. One cell is one unit.
 */
export class Grid {
  readonly high: Float32Array;
  private ways = new Map<number, Task>();
  /** The one that is being worked on, and those that wait for it. */
  private now: Task | null = null;
  private line: Task[] = [];
  private turn = false;
  /** Where that work goes on: a ring of eight lists is enough, because no step costs more than seven. */
  private into: Uint16Array;
  private spare: Uint16Array;
  private rings: number[][] = Array.from({ length: 8 }, () => []);
  private dist = 0;
  private left = 0;
  private clock = 0;

  /** `keep` is how many goals it remembers the way to. */
  constructor(readonly w: number, readonly h: number, private keep = 96) {
    this.high = new Float32Array(w * h);
    this.into = this.spare = new Uint16Array(w * h);
  }

  /** How high the cell is. Beyond the edge nobody gets. */
  at(x: number, z: number): number { return x < 0 || z < 0 || x >= this.w || z >= this.h ? Infinity : this.high[z * this.w + x]; }
  /** The same for any place, not only for whole cells. */
  over(x: number, z: number): number { return this.at(Math.floor(x), Math.floor(z)); }
  set(x: number, z: number, high: number): void {
    const c = z * this.w + x, was = this.high[c];
    if (was === high) return;
    this.high[c] = high;
    // Only whether one can walk there matters for the ways.
    if ((was > 0) !== (high > 0)) for (const t of this.ways.values()) if (!t.stale) { t.stale = true; if (t !== this.now) this.line.push(t); }
  }
  fill(x: number, z: number, w: number, d: number, high: number): void {
    for (let j = z; j < z + d; j++) for (let i = x; i < x + w; i++) this.set(i, j, high);
  }

  // ---- standing ------------------------------------------------------------------------------

  /** The highest ground under a round foot that is no higher than the foot itself. */
  floor(x: number, z: number, r: number, feet: number): number {
    let top = 0;
    for (let cz = Math.floor(z - r); cz <= Math.floor(z + r); cz++) {
      for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
        const h = this.at(cx, cz);
        if (h > top && h <= feet + 0.05 && hyp(x - Math.max(cx, Math.min(cx + 1, x)), z - Math.max(cz, Math.min(cz + 1, z))) < r) top = h;
      }
    }
    return top;
  }
  /** Pushes a round body out of whatever is higher than its feet. */
  push(p: { x: number; z: number }, r: number, feet: number): void {
    for (let n = 0; n < 2; n++) {
      for (let cz = Math.floor(p.z - r); cz <= Math.floor(p.z + r); cz++) {
        for (let cx = Math.floor(p.x - r); cx <= Math.floor(p.x + r); cx++) {
          if (this.at(cx, cz) <= feet + 0.05) continue;
          const nx = Math.max(cx, Math.min(cx + 1, p.x)), nz = Math.max(cz, Math.min(cz + 1, p.z));
          const dx = p.x - nx, dz = p.z - nz, d = hyp(dx, dz);
          if (d >= r || d === 0) continue;
          p.x = nx + (dx / d) * r;
          p.z = nz + (dz / d) * r;
        }
      }
    }
  }

  // ---- seeing and shooting -------------------------------------------------------------------

  /** How far a ray gets before a cell or the ground stops it. Its direction has length 1. Cells no higher than `under` do not count. */
  cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number, under = 0): number {
    if (dy < 0) max = Math.min(max, -y / dy);
    let cx = Math.floor(x), cz = Math.floor(z);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ix = Math.abs(1 / dx), iz = Math.abs(1 / dz);
    let tx = dx === 0 ? Infinity : (dx > 0 ? cx + 1 - x : x - cx) * ix;
    let tz = dz === 0 ? Infinity : (dz > 0 ? cz + 1 - z : z - cz) * iz;
    let t = 0;
    while (t < max) {
      const out = Math.min(tx, tz), h = this.at(cx, cz);
      if (h > under) {
        if (y + dy * t < h) return t;
        // Comes down onto the top of it before it leaves the cell.
        if (dy < 0) { const hit = (h - y) / dy; if (hit < out && hit <= max) return hit; }
      }
      t = out;
      if (tx < tz) { cx += sx; tx += ix; } else { cz += sz; tz += iz; }
    }
    return max;
  }
  /** Whether nothing stands between two places. */
  clear(x: number, y: number, z: number, x2: number, y2: number, z2: number): boolean {
    const dx = x2 - x, dy = y2 - y, dz = z2 - z, d = hyp3(dx, dy, dz);
    return d < 1e-6 || this.cast(x, y, z, dx / d, dy / d, dz / d, d) >= d - 1e-6;
  }

  // ---- finding the way -----------------------------------------------------------------------

  /** Whether a body as wide as `r` on each side can walk there in a straight line. */
  straight(x: number, z: number, x2: number, z2: number, r = 0.33): boolean {
    const d = hyp(x2 - x, z2 - z);
    if (d < 1e-3) return true;
    const ux = (x2 - x) / d, uz = (z2 - z) / d;
    const sx = ux > 0 ? 1 : -1, sz = uz > 0 ? 1 : -1, ix = Math.abs(1 / ux), iz = Math.abs(1 / uz);
    // Along both sides of it and the middle. Everybody asks this for many cells a step, so it goes along them by itself: for
    // `cast`, and for a list of the three, the browser would have to put away every number.
    for (let n = -1; n < 2; n++) {
      const px = x - uz * (n * r), pz = z + ux * (n * r);
      let cx = Math.floor(px), cz = Math.floor(pz), t = 0;
      let tx = ux === 0 ? Infinity : (ux > 0 ? cx + 1 - px : px - cx) * ix, tz = uz === 0 ? Infinity : (uz > 0 ? cz + 1 - pz : pz - cz) * iz;
      while (t < d) {
        if (this.at(cx, cz) > 0.1) { if (t < d - 1e-3) return false; break; }
        if (tx < tz) { t = tx; cx += sx; tx += ix; } else { t = tz; cz += sz; tz += iz; }
      }
    }
    return true;
  }
  /** The way to a cell. The work is done by `work`, so a new one is empty at first. */
  way(x: number, z: number): Way {
    const goal = Math.floor(z) * this.w + Math.floor(x);
    let t = this.ways.get(goal);
    if (!t) {
      if (this.ways.size >= this.keep) {
        let old: Task | null = null;
        for (const o of this.ways.values()) if (!old || o.used < old.used) old = o;
        this.ways.delete(old!.goal);
        this.line = this.line.filter((o) => o !== old);
        if (this.now === old) this.now = null;
      }
      t = { far: new Uint16Array(this.w * this.h).fill(NO_WAY), done: false, goal, stale: true, used: 0 };
      this.line.push(t);
      this.ways.set(goal, t);
    }
    t.used = ++this.clock;
    return t;
  }
  /** Goes on with the ways that are not done, for so many cells. */
  work(cells = Infinity): void {
    while (cells > 0 && (this.now || this.begin())) cells = this.spread(this.now!, cells);
  }
  /** Takes the next in line. Every second time one that nobody can use yet goes first. */
  private begin(): boolean {
    if (!this.line.length) return false;
    this.turn = !this.turn;
    const fresh = this.turn ? this.line.findIndex((t) => !t.done) : -1, [t] = this.line.splice(Math.max(0, fresh), 1);
    this.now = t;
    t.stale = false;
    // The first time there is nothing to lose, and what is known already is of use.
    this.into = t.done ? this.spare : t.far;
    this.into.fill(NO_WAY);
    this.into[t.goal] = 0;
    for (const r of this.rings) r.length = 0;
    this.rings[0].push(t.goal);
    this.dist = 0;
    this.left = 1;
    return true;
  }
  private spread(t: Task, cells: number): number {
    const { w, h, high, into: far, rings } = this;
    while (this.left > 0) {
      const at = this.dist, now = rings[at & 7];
      while (now.length) {
        if (cells-- <= 0) return 0;
        const c = now.pop()!;
        this.left--;
        if (far[c] !== at) continue;
        const x = c % w, z = (c / w) | 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const nx = x + a, nz = z + b;
          if ((!a && !b) || nx < 0 || nz < 0 || nx >= w || nz >= h || high[nz * w + nx] > 0) continue;
          // Nobody squeezes through between two corners.
          if (a && b && (high[z * w + nx] > 0 || high[nz * w + x] > 0)) continue;
          const n = nz * w + nx, d = at + (a && b ? 7 : 5);
          if (d < far[n]) { far[n] = d; rings[d & 7].push(n); this.left++; }
        }
      }
      this.dist++;
    }
    if (t.done) { this.spare = t.far; t.far = far; }
    t.done = true;
    this.now = null;
    // Something changed meanwhile, so once more, after the others.
    if (t.stale) this.line.push(t);
    return cells;
  }
  /**
   * Where to head for from a place to follow a way: the last of the next `ahead` cells that can be
   * walked to in a straight line. Null where there is none, or where it is not known yet.
   */
  next(way: Way, px: number, pz: number, ahead = 9): [x: number, z: number] | null {
    const { w, h } = this, { far } = way;
    let x = Math.floor(px), z = Math.floor(pz), bx = 0, bz = 0, any = false;
    for (let n = 0; n < ahead; n++) {
      let low = this.at(x, z) === Infinity ? NO_WAY : far[z * w + x], nx = x, nz = z;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const cx = x + a, cz = z + b;
        if (cx < 0 || cz < 0 || cx >= w || cz >= h || far[cz * w + cx] >= low || (a && b && (this.at(x, cz) > 0 || this.at(cx, z) > 0))) continue;
        low = far[cz * w + cx]; nx = cx; nz = cz;
      }
      if (nx === x && nz === z) break;
      x = nx; z = nz;
      if (any && !this.straight(px, pz, x + 0.5, z + 0.5)) break;
      bx = x + 0.5; bz = z + 0.5; any = true;
    }
    return any ? [bx, bz] : null;
  }
}
