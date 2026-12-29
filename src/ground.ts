// A flat field seen from a raised camera, for games drawn with a plain 2D canvas.
// x runs to the right, y towards the camera, z up from the ground. The unit is the game's own.
export interface Lens {
  /** Where the camera is. */
  x: number; y: number; z: number;
  /** How far it looks down, in radians: 0 is level, a quarter turn is straight down. */
  tilt: number;
  /** How much it takes in from top to bottom, in radians. */
  fov: number;
}
/** A point on the screen. `k` is how many pixels one unit is there, `d` how far away it is. */
export interface Spot { x: number; y: number; k: number; d: number }

export class GroundView {
  w = 1;
  h = 1;
  lens: Lens = { x: 0, y: 0, z: 10, tilt: 0.5, fov: 0.6 };
  private sin = 0;
  private cos = 1;
  private f = 1;

  /** The size of the picture. */
  size(w: number, h: number): void { this.w = w; this.h = h; this.look({}); }
  look(to: Partial<Lens>): void {
    Object.assign(this.lens, to);
    this.sin = Math.sin(this.lens.tilt);
    this.cos = Math.cos(this.lens.tilt);
    this.f = this.h / 2 / Math.tan(this.lens.fov / 2);
  }
  /** Where a point of the field is on the screen. Behind the camera `k` is 0. */
  at(x: number, y: number, z = 0): Spot {
    const v = y - this.lens.y;
    const u = z - this.lens.z;
    const d = -v * this.cos - u * this.sin;
    if (d < 0.01) return { x: 0, y: 0, k: 0, d };
    const k = this.f / d;
    return { x: this.w / 2 + (x - this.lens.x) * k, y: this.h / 2 - (u * this.cos - v * this.sin) * k, k, d };
  }
  /** Which point at height `z` is under a point of the screen, or null for the sky. */
  back(sx: number, sy: number, z = 0): { x: number; y: number } | null {
    const up = (this.h / 2 - sy) / this.f;
    const fall = this.sin - up * this.cos;
    if (fall <= 1e-6) return null;
    const d = (this.lens.z - z) / fall;
    return { x: this.lens.x + ((sx - this.w / 2) / this.f) * d, y: this.lens.y - (this.cos + up * this.sin) * d };
  }
  /** How flat a circle on the ground looks at a spot: its height for a width of 1. */
  flat(s: Spot): number { return Math.min(1, this.sin + ((s.y - this.h / 2) / this.f) * this.cos); }
  /** Sorts things so that the far ones are drawn first. */
  static order(a: { y: number }, b: { y: number }): number { return a.y - b.y; }
}
