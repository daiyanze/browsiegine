import { picture } from './picture';

/** Makes a canvas fill the window and returns its pixels for each CSS pixel, at most `most` and `picture.sharp`. */
export function fillWindow(c: HTMLCanvasElement, most = 2): number {
  const d = picture.scale(most);
  c.width = Math.round(innerWidth * d);
  c.height = Math.round(innerHeight * d);
  return d;
}

/** Where a flat world lies on the canvas. `x` and `y` are what it looks at, `ox` and `oy` where the world's corner is drawn. */
export class Camera {
  /** Canvas pixels for each unit of the world. */
  scale = 1;
  ox = 0;
  oy = 0;
  private jolt = 0;
  /** Less moving about for those who asked their system for it. */
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private w: number, private h: number, public x = w / 2, public y = h / 2) {}

  /** All of the world in the middle of a canvas of this size. */
  whole(width: number, height: number): void {
    this.ox = (width - this.w * this.scale) / 2;
    this.oy = (height - this.h * this.scale) / 2;
  }
  /** Goes towards a place, quicker with a higher `rate`, and alike at every frame rate. */
  glide(x: number, y: number, dt: number, rate = 7): void {
    const k = 1 - Math.exp(-dt * rate);
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
  }
  /** Shows `w` by `h` of the world around what it looks at, never past the world's edges. */
  frame(w: number, h: number): void {
    const held = (v: number, half: number, most: number) => (half * 2 >= most ? most / 2 : Math.max(half, Math.min(most - half, v)));
    this.x = held(this.x, w / 2, this.w);
    this.y = held(this.y, h / 2, this.h);
    this.ox = (w / 2 - this.x) * this.scale;
    this.oy = (h / 2 - this.y) * this.scale;
  }

  /** Shakes by this many units. The strongest one counts, they do not add up. */
  shake(by: number): void { this.jolt = Math.max(this.jolt, by); }
  calm(): void { this.jolt = 0; }
  /** Call once a frame. `fade` is in units a second. With a `rate` it fades quickly at first and then slowly. */
  settle(dt: number, fade = 45, rate = 0): void { this.jolt = Math.max(0, this.jolt * Math.exp(-dt * rate) - dt * fade); }
  /** How far off the picture is just now, in canvas pixels. */
  off(tick: number): [number, number] {
    const by = this.still ? 0 : this.jolt;
    return [Math.sin(tick * 1.9) * by * this.scale, Math.cos(tick * 2.3) * by * this.scale];
  }
  /** The same without any order to it: up to half the shake to each side. */
  jitter(): [number, number] {
    const by = this.still ? 0 : this.jolt * this.scale;
    return [(Math.random() - 0.5) * by, (Math.random() - 0.5) * by];
  }
}
