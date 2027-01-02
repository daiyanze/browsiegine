import type { Controls } from './controls';
import { Gestures } from './gestures';
import { clamp } from './math';

/** Pixels a second that a stick or key moves it. */
const GO = 900;
/** How much one press of a key or button zooms. */
const MORE = 1.5;

/**
 * A map, a board or a picture that one moves and zooms as in an app: drag it, throw it, spread two fingers, tap twice. With a mouse one
 * drags and uses the wheel, and with `controls` there are keys and buttons too. It never leaves the element.
 *
 * It moves the first child of the element, or with `draw` whatever you draw. A place on it is shown at `x + place * scale`.
 */
export class Zoom {
  /** Where the corner of the map is, in pixels from the corner of the element. */
  x = 0;
  y = 0;
  scale = 1;
  /** In radians clockwise, always 0 without `turn`. */
  angle = 0;
  /** Whether it is moving, by itself or with a finger. */
  get moving(): boolean { return this.frame !== 0 || this.hand.busy; }

  private hand: Gestures;
  private frame = 0;
  private then = 0;
  private vx = 0;
  private vy = 0;
  /** Where it is going, and the point of the element that stays where it is meanwhile. */
  private to: { scale: number; angle: number; x: number; y: number } | null = null;
  private last = 0;
  private offs: (() => void)[] = [];

  /**
   * `min` and `max` are the smallest and the largest `scale`. `size` is how large the map is at scale 1, if that is not the first child. With `turn` two fingers also turn it.
   * `tap` and `hold` get the place on the map. A second tap zooms to `near`, or back to the smallest; `near: 0` leaves it out, and then `tap` need not wait for it.
   *
   * `controls` adds the actions `zoomIn` and `zoomOut`, on the plus and minus keys and the lower shoulder buttons, and with `turn` `turnLeft` and `turnRight`, on the brackets. The right stick moves the map.
   * `move` gives a way from elsewhere, such as `() => controls.move`, for a map that the arrows may move. `on` says whether the player may move it now. `still` says whether the player wants less motion, if not the system.
   */
  constructor(readonly el: HTMLElement, private how: {
    min?: number; max?: number; near?: number; size?: () => [number, number]; turn?: boolean; draw?: (z: Zoom) => void;
    tap?: (x: number, y: number) => void; hold?: (x: number, y: number) => void;
    controls?: Controls<any>; move?: () => { x: number; y: number } | null; on?: () => boolean; still?: () => boolean;
  } = {}) {
    const { controls, near = 2.5 } = how, place = (fn?: (x: number, y: number) => void) => fn && ((x: number, y: number) => { const p = this.place(x, y); fn(p.x, p.y); });
    if (!how.draw) { el.style.overflow = 'hidden'; const c = el.firstElementChild as HTMLElement | null; if (c) c.style.transformOrigin = '0 0'; }
    this.scale = this.fits(1);
    this.hand = new Gestures(el, {
      on: () => { if (!this.able) return false; this.stop(); return true; },
      tap: place(how.tap), hold: place(how.hold),
      // Back to all of it also means upright.
      double: near ? (x, y) => (this.scale > this.least * 1.2 ? this.glide({ scale: this.least, angle: Math.round(this.angle / (2 * Math.PI)) * 2 * Math.PI, x, y }) : this.zoom(near * this.least, x, y)) : undefined,
      move: (g) => { this.stop(); this.x += g.dx; this.y += g.dy; this.about(g.x, g.y, this.scale * g.scale, this.angle + (how.turn ? g.turn : 0)); this.show(); },
      end: (vx, vy) => { if (this.calm) return; this.vx = vx; this.vy = vy; if (Math.abs(vx) + Math.abs(vy) > 40) this.run(); },
    });
    if (controls) {
      const add = (name: string, keys: string[], pad: ('l1' | 'r1' | 'l2' | 'r2')[], run: () => void) => controls.add(name, { keys, pad, run: () => { if (this.able) run(); } });
      add('zoomIn', ['Equal', 'NumpadAdd'], ['r2'], () => this.zoom(this.aim * MORE));
      add('zoomOut', ['Minus', 'NumpadSubtract'], ['l2'], () => this.zoom(this.aim / MORE));
      if (how.turn) { add('turnLeft', ['BracketLeft'], ['l1'], () => this.turn(-Math.PI / 4)); add('turnRight', ['BracketRight'], ['r1'], () => this.turn(Math.PI / 4)); }
    }
    if (controls) this.offs.push(controls.on('read', () => {
      const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000), a = controls.pad.active ? controls.pad.right : null, b = how.move?.(), x = (a?.x ?? 0) + (b?.x ?? 0), y = (a?.y ?? 0) + (b?.y ?? 0);
      this.last = now;
      if ((x || y) && this.able) { this.stop(); this.pan(-x * GO * dt, -y * GO * dt); }
    }));
    this.show();
  }

  /** The place on the map at a point of the element. */
  place(x: number, y: number): { x: number; y: number } {
    const c = Math.cos(this.angle) / this.scale, s = Math.sin(this.angle) / this.scale, dx = x - this.x, dy = y - this.y;
    return { x: dx * c + dy * s, y: dy * c - dx * s };
  }
  /** Moves it by so many pixels. */
  pan(dx: number, dy: number): void { this.x += dx; this.y += dy; this.show(); }
  /** Glides to a scale. The point of the element stays where it is, or without one the middle. */
  zoom(scale: number, x = this.el.clientWidth / 2, y = this.el.clientHeight / 2): void { this.glide({ scale: this.fits(scale), angle: this.to?.angle ?? this.angle, x, y }); }
  /** Turns it by so many radians about the middle. */
  turn(by: number): void { this.glide({ scale: this.aim, angle: (this.to?.angle ?? this.angle) + by, x: this.el.clientWidth / 2, y: this.el.clientHeight / 2 }); }
  /** Shows a place on the map in the middle, at once. */
  look(x: number, y: number, scale = this.scale): void {
    this.stop();
    this.scale = this.fits(scale);
    const c = Math.cos(this.angle) * this.scale, s = Math.sin(this.angle) * this.scale;
    this.x = this.el.clientWidth / 2 - (x * c - y * s);
    this.y = this.el.clientHeight / 2 - (x * s + y * c);
    this.show();
  }
  /** Draws it again, such as after the element has another size. */
  show(): void {
    this.scale = this.fits(this.scale);
    this.keep();
    if (this.how.draw) return this.how.draw(this);
    const c = this.el.firstElementChild as HTMLElement | null;
    if (c) c.style.transform = `translate(${this.x}px,${this.y}px)${this.angle ? ` rotate(${this.angle}rad)` : ''} scale(${this.scale})`;
  }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { this.stop(); this.hand.close(); for (const f of this.offs) f(); this.offs = []; }

  private get able(): boolean { return (!this.how.on || this.how.on()) && this.el.getClientRects().length > 0; }
  private get calm(): boolean { return this.how.still?.() ?? matchMedia('(prefers-reduced-motion: reduce)').matches; }
  private get aim(): number { return this.to?.scale ?? this.scale; }
  private get least(): number { return this.how.min ?? 1; }
  private fits(s: number): number { return clamp(s, this.least, this.how.max ?? 4); }
  private size(): [number, number] {
    if (this.how.size) return this.how.size();
    const c = this.how.draw ? null : this.el.firstElementChild as HTMLElement | null;
    return c ? [c.offsetWidth, c.offsetHeight] : [this.el.clientWidth, this.el.clientHeight];
  }
  /** What is smaller than the element lies in its middle, and what is larger fills it. A turned one only keeps its middle on the map. */
  private keep(): void {
    const [w, h] = this.size(), { clientWidth: W, clientHeight: H } = this.el, one = (at: number, size: number, room: number) => (size <= room ? (room - size) / 2 : clamp(at, room - size, 0));
    if (!w || !h || !W || !H) return;
    if (!this.angle) { this.x = one(this.x, w * this.scale, W); this.y = one(this.y, h * this.scale, H); return; }
    const p = this.place(W / 2, H / 2), dx = p.x - clamp(p.x, 0, w), dy = p.y - clamp(p.y, 0, h), c = Math.cos(this.angle) * this.scale, s = Math.sin(this.angle) * this.scale;
    this.x += dx * c - dy * s;
    this.y += dx * s + dy * c;
  }
  /** Another scale and angle, and what was at this point of the element still is. */
  private about(x: number, y: number, scale: number, angle: number): void {
    const p = this.place(x, y);
    this.scale = this.fits(scale);
    this.angle = angle;
    const c = Math.cos(angle) * this.scale, s = Math.sin(angle) * this.scale;
    this.x = x - (p.x * c - p.y * s);
    this.y = y - (p.x * s + p.y * c);
  }
  private stop(): void { cancelAnimationFrame(this.frame); this.frame = 0; this.to = null; this.vx = this.vy = 0; }
  private run(): void { if (!this.frame) { this.then = 0; this.frame = requestAnimationFrame(this.step); } }
  private glide(to: NonNullable<Zoom['to']>): void {
    this.vx = this.vy = 0;
    if (this.calm) { this.stop(); this.about(to.x, to.y, to.scale, to.angle); this.show(); return; }
    this.to = to;
    this.run();
  }
  private step = (now: number): void => {
    const dt = this.then ? Math.min(0.05, (now - this.then) / 1000) : 1 / 60, { to } = this;
    this.then = now;
    let on: boolean;
    if (to) {
      const k = 1 - Math.exp(-dt * 14), scale = this.scale * (to.scale / this.scale) ** k, angle = this.angle + (to.angle - this.angle) * k;
      on = Math.abs(scale / to.scale - 1) > 0.002 || Math.abs(angle - to.angle) > 0.002;
      this.about(to.x, to.y, on ? scale : to.scale, on ? angle : to.angle);
      if (!on) this.to = null;
    } else {
      const k = Math.exp(-dt * 5), { x, y } = this;
      this.x += (this.vx * (1 - k)) / 5; this.y += (this.vy * (1 - k)) / 5;
      const [wx, wy] = [this.x, this.y];
      this.keep();
      // At the edge it stops that way.
      this.vx = this.x === wx ? this.vx * k : 0; this.vy = this.y === wy ? this.vy * k : 0;
      on = Math.abs(this.vx) + Math.abs(this.vy) > 15 && (this.x !== x || this.y !== y);
    }
    this.frame = on ? requestAnimationFrame(this.step) : 0;
    this.show();
  };
}
