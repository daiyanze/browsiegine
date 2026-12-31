// Darkness over a flat world, with light in it: around fires and lamps, and as far as somebody sees past the walls.
// It is only for the eye. Who is seen by whom is for the rules of the game to say, see `Grid.clear`.
import type { Grid } from './grid';

/** What stands in the way of light: something square from its upper left corner, or something round. What has no `h` or is `gone` does not count. */
export type Blind = { x: number; y: number; w: number; h?: number; gone?: boolean } | { x: number; y: number; r: number };
/** The corners of what is seen from a place, one after the other: x, y, x, y and so on. */
export type Shape = readonly number[];

/**
 * A dark sheet with holes where there is light. For each picture: `begin`, then every light in any order, then
 * `draw` over the world and under what is always bright, like the score. Where two lights meet it is brighter.
 */
export class Dark {
  /** The sheet itself, for a small map or for the ground of a 3D world. Its size is known after the first `begin`. */
  readonly canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!;
  private x = 0;
  private y = 0;
  private w = 0;
  private h = 0;
  private deep = 0;

  /** `size` is how many pixels its longer side has. Few are enough for soft light, take more where walls throw sharp shadows. */
  constructor(public color = '#0b1020', private size = 480) {}

  /** Darkens this part of the world, usually what the camera shows. `deep` goes from 0, broad day, to 1, nothing to be seen. */
  begin(x: number, y: number, w: number, h: number, deep = 1): void {
    this.x = x; this.y = y; this.w = w; this.h = h;
    this.deep = w > 0 && h > 0 ? Math.min(1, deep) : 0;
    if (!(this.deep > 0)) { this.deep = 0; if (this.canvas.width) this.wipe(); return; }
    const k = this.size / Math.max(w, h), wide = Math.max(1, Math.round(w * k)), tall = Math.max(1, Math.round(h * k)), { c, canvas } = this;
    if (canvas.width !== wide || canvas.height !== tall) { canvas.width = wide; canvas.height = tall; } else this.wipe();
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = this.deep;
    c.fillStyle = this.color;
    c.fillRect(0, 0, wide, tall);
    c.globalCompositeOperation = 'destination-out';
    c.setTransform(wide / w, 0, 0, tall / h, -x * (wide / w), -y * (tall / h));
  }
  private wipe(): void { this.c.setTransform(1, 0, 0, 1, 0, 0); this.c.clearRect(0, 0, this.canvas.width, this.canvas.height); }

  /**
   * A round light that fades towards its edge at `r`. `bright` goes from 0 to 1. Up to `core`, a part of `r`
   * from 0 to 1, it does not fade yet. With a `shape` from `sight` the walls stop it.
   */
  light(x: number, y: number, r: number, bright = 1, { core = 0, shape }: { core?: number; shape?: Shape } = {}): void {
    if (!this.deep || !(r > 0) || !(bright > 0) || x + r < this.x || x - r > this.x + this.w || y + r < this.y || y - r > this.y + this.h) return;
    const { c } = this, soft = c.createRadialGradient(x, y, r * Math.max(0, Math.min(0.99, core)), x, y, r);
    soft.addColorStop(0, '#000');
    soft.addColorStop(0.5, 'rgba(0,0,0,.7)');
    soft.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = soft;
    c.globalAlpha = Math.min(1, bright);
    if (shape) this.fill(shape); else c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  /** Lights all of a shape evenly: what somebody sees from where they stand. */
  show(shape: Shape, bright = 1): void {
    if (!this.deep || !(bright > 0)) return;
    this.c.fillStyle = '#000';
    this.c.globalAlpha = Math.min(1, bright);
    this.fill(shape);
  }
  private fill(shape: Shape): void {
    const { c } = this;
    c.beginPath();
    for (let i = 0; i < shape.length; i += 2) c.lineTo(shape[i], shape[i + 1]);
    c.fill();
  }

  /** Lays it over the world. The canvas has to be set to the world's units, as for everything else in it. */
  draw(g: CanvasRenderingContext2D): void {
    if (!this.deep) return;
    const was = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = true;
    g.drawImage(this.canvas, this.x, this.y, this.w, this.h);
    g.imageSmoothingEnabled = was;
  }
}

/** Rays all around for what is round, and how far beside a corner a ray passes it. */
const RAYS = 72, BESIDE = 1e-5;

/**
 * What can be seen from (x, y), at most `r` far: the shape for `Dark`. The walls are a list, or a `Grid`, where
 * y is its z, or for ground of any other kind a function that says how far one sees in a direction of length 1.
 * What (x, y) lies in does not count, so a lamp may hang in a wall. `into` is how deep light gets into a wall,
 * so that its edge is seen. Cells of a grid no higher than `under` do not count.
 */
export function sight(x: number, y: number, r: number, walls: readonly Blind[] | Grid | ((dx: number, dy: number) => number), into = 0, under = 0): number[] {
  const turns: number[] = [], out: number[] = [];
  const beside = (px: number, py: number): void => { const a = Math.atan2(py - y, px - x); turns.push(a - BESIDE, a + BESIDE); };
  const even = typeof walls === 'function' ? RAYS * 5 : RAYS;
  // Not straight along the axes, where the walls are.
  for (let i = 0; i < even; i++) turns.push(((i + 0.37) / even) * Math.PI * 2 - Math.PI);
  const far = typeof walls === 'function' ? walls : 'cast' in walls ? cells(x, y, r, walls, under, beside) : things(x, y, r, walls, beside);
  turns.sort((a, b) => a - b);
  for (const a of turns) {
    const dx = Math.cos(a), dy = Math.sin(a), d = Math.max(0, Math.min(r, far(dx, dy) + into));
    out.push(x + dx * d, y + dy * d);
  }
  return out;
}

/** Turns to every corner of the ground around, and to where a wall leaves the circle. */
function cells(x: number, y: number, r: number, grid: Grid, under: number, beside: (x: number, y: number) => void): (dx: number, dy: number) => number {
  const wall = (cx: number, cy: number): boolean => grid.at(cx, cy) > under;
  const x0 = Math.max(0, Math.ceil(x - r)), x1 = Math.min(grid.w, Math.floor(x + r)), y0 = Math.max(0, Math.ceil(y - r)), y1 = Math.min(grid.h, Math.floor(y + r));
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const a = wall(i - 1, j - 1), b = wall(i, j - 1), c = wall(i - 1, j), d = wall(i, j);
    // Not in the middle of a straight wall.
    if (!(a === b && c === d) && !(a === c && b === d) && (i - x) ** 2 + (j - y) ** 2 < r * r) beside(i, j);
  }
  for (let i = x0; i <= x1; i++) { const s = Math.sqrt(r * r - (i - x) ** 2); for (const v of [y - s, y + s]) if (wall(i - 1, Math.floor(v)) !== wall(i, Math.floor(v))) beside(i, v); }
  for (let j = y0; j <= y1; j++) { const s = Math.sqrt(r * r - (j - y) ** 2); for (const v of [x - s, x + s]) if (wall(Math.floor(v), j - 1) !== wall(Math.floor(v), j)) beside(v, j); }
  const cx = Math.floor(x), cy = Math.floor(y), inside = wall(cx, cy);
  return (dx, dy) => {
    // Out of its own cell first.
    const t = inside ? Math.min(dx ? (dx > 0 ? cx + 1 - x : cx - x) / dx : Infinity, dy ? (dy > 0 ? cy + 1 - y : cy - y) / dy : Infinity) + 1e-9 : 0;
    return t >= r ? r : t + grid.cast(x + dx * t, 0, y + dy * t, dx, 0, dy, r - t, under);
  };
}

function things(x: number, y: number, r: number, walls: readonly Blind[], beside: (x: number, y: number) => void): (dx: number, dy: number) => number {
  const near: { round: boolean; x: number; y: number; x2: number; y2: number }[] = [];
  for (const b of walls) {
    if ('r' in b) {
      const dx = b.x - x, dy = b.y - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= b.r || d >= r + b.r) continue;
      near.push({ round: true, x: dx, y: dy, x2: b.r, y2: 0 });
      const wide = Math.asin(b.r / d), a = Math.atan2(dy, dx);
      for (let i = -6; i <= 6; i++) { const t = a + (wide * i) / 6; beside(x + Math.cos(t), y + Math.sin(t)); }
      continue;
    }
    if (b.gone || b.h === undefined) continue;
    const x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
    const nx = Math.max(x1, Math.min(x2, x)), ny = Math.max(y1, Math.min(y2, y));
    if ((nx === x && ny === y) || (nx - x) ** 2 + (ny - y) ** 2 >= r * r) continue;
    near.push({ round: false, x: x1 - x, y: y1 - y, x2: x2 - x, y2: y2 - y });
    for (const i of [x1, x2]) {
      for (const j of [y1, y2]) beside(i, j);
      const s = Math.sqrt(Math.max(0, r * r - (i - x) ** 2));
      for (const v of [y - s, y + s]) if (s && v > y1 && v < y2) beside(i, v);
    }
    for (const j of [y1, y2]) { const s = Math.sqrt(Math.max(0, r * r - (j - y) ** 2)); for (const v of [x - s, x + s]) if (s && v > x1 && v < x2) beside(v, j); }
  }
  return (dx, dy) => {
    let far = r;
    for (const b of near) {
      if (b.round) {
        const along = b.x * dx + b.y * dy, q = b.x2 * b.x2 - (b.x * dy - b.y * dx) ** 2;
        if (along > 0 && q > 0) far = Math.min(far, along - Math.sqrt(q));
        continue;
      }
      const ax = b.x / dx, bx = b.x2 / dx, ay = b.y / dy, by = b.y2 / dy;
      const from = Math.max(Math.min(ax, bx), Math.min(ay, by));
      if (from >= 0 && from < far && from <= Math.min(Math.max(ax, bx), Math.max(ay, by))) far = from;
    }
    return far;
  };
}
