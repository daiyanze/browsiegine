import { SenseError } from './sense';

/** Degrees that count as holding still, and that count as tilted all the way unless the game says so. */
const DEAD = 2;
const FULL = 25;
/** Pushed harder than this, in m/s², and back again within so many milliseconds is a shake. */
const JOLT = 13;
const BACK = 500;
const DEG = Math.PI / 180;

type Vec = [x: number, y: number, z: number];
/** The axes of the ground, east, north and up, as the device sees them. */
type Frame = [Vec, Vec, Vec];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const asin = (v: number) => Math.asin(Math.max(-1, Math.min(1, v))) / DEG;

/**
 * How a phone or tablet is held and moved. Everything is told as the player sees the screen, whichever
 * way it is turned: x goes right and y goes down. Browsers disagree about some signs and axes, which is
 * settled here.
 */
export class Motion {
  /** How far the device leans away from how it was held at `level`, as a stick: a length from 0 to 1, down is positive. */
  tilt = { x: 0, y: 0 };
  /** How it is being pushed now, in m/s² and without gravity. z comes out of the screen. */
  push = { x: 0, y: 0, z: 0 };
  /** Where the player looks past the screen, in degrees clockwise from north, or null where there is no compass. */
  heading: number | null = null;
  private frame: Frame | null = null;
  private up: Vec | null = null;
  private at = 0;
  private gravity: Vec | null = null;
  private since = 0;
  private pitch = 0;
  private roll = 0;
  private angle = 0;
  private levelled = false;
  private moved: [number, number] = [0, 0];
  /** 1 where pushes are told as the standard says, -1 on iPhones, 0 until that is known. */
  private sign = 0;
  private jolt: { v: Vec; t: number } | null = null;
  private shook = false;
  private felt: (() => void) | null = null;
  private offs: (() => void)[] = [];
  private asked = 0;

  /** `full` is how many degrees are tilted all the way. */
  constructor(public full = FULL) {}

  /** Whether the device tells how it moves. */
  get live(): boolean { return this.offs.length > 0 && !!this.up; }

  /**
   * Begins to listen. Call it from a press, because iPhones ask the player and only do so then.
   * How the device is held now becomes the middle, see `level`. Throws a `SenseError`, 'none' on most computers.
   */
  async open(): Promise<void> {
    if (this.live) return;
    if (typeof DeviceOrientationEvent === 'undefined' || !isSecureContext) throw new SenseError('unsupported');
    // A frame that may not know hears nothing. Chrome says so, others only stay silent.
    const may = (document as { featurePolicy?: { allowsFeature(name: string): boolean } }).featurePolicy;
    if (may && !(may.allowsFeature('accelerometer') && may.allowsFeature('gyroscope'))) throw new SenseError('denied');
    const mine = ++this.asked;
    // Both at once, while the press still counts. The player is asked only once.
    type Asks = { requestPermission?: () => Promise<string> };
    const asks = [DeviceOrientationEvent, typeof DeviceMotionEvent === 'undefined' ? null : DeviceMotionEvent] as (Asks | null)[];
    const said = await Promise.all(asks.map((a) => a?.requestPermission?.().catch(() => 'denied')));
    if (said.includes('denied')) throw new SenseError('denied');
    if (mine !== this.asked) return;
    this.stop();
    this.since = performance.now();
    this.listen('deviceorientation', (e) => this.lean(e as DeviceOrientationEvent));
    this.listen('devicemotion', (e) => this.shove(e as DeviceMotionEvent));
    if ('ondeviceorientationabsolute' in window) this.listen('deviceorientationabsolute', (e) => this.north(e as DeviceOrientationEvent));
    // A device without sensors says nothing, or once that it knows nothing.
    await new Promise<void>((done) => { const t = setTimeout(done, 1200); this.felt = () => { clearTimeout(t); done(); }; });
    if (mine !== this.asked || this.up) return;
    this.stop();
    throw new SenseError('none');
  }
  /** Stops listening. */
  shut(): void { this.asked++; this.felt?.(); this.stop(); }

  /** Makes how the device is held now the middle of `tilt`. Call it when a round begins. */
  level(): void {
    this.levelled = !!this.up;
    if (!this.up) return;
    const [x, y, z] = this.seen(this.up);
    this.roll = asin(-x);
    this.pitch = Math.atan2(y, z);
    this.lay();
  }
  /** How far the device was turned since the last time, in degrees: to the right and down. For aiming and looking around. */
  turned(): [dx: number, dy: number] { const m = this.moved; this.moved = [0, 0]; return m; }
  /** Whether it was shaken since the last time. */
  shaken(): boolean { const s = this.shook; this.shook = false; return s; }

  private listen(type: string, fn: (e: Event) => void): void {
    addEventListener(type, fn);
    this.offs.push(() => removeEventListener(type, fn));
  }
  private stop(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.frame = this.up = this.gravity = this.jolt = this.felt = this.heading = null;
    this.levelled = this.shook = false;
    this.moved = [0, 0];
    this.tilt = { x: 0, y: 0 };
    this.push = { x: 0, y: 0, z: 0 };
  }

  private lean(e: DeviceOrientationEvent): void {
    if (e.beta === null || e.gamma === null) return;
    const now = frameOf(e.alpha ?? 0, e.beta, e.gamma), was = this.frame, gap = e.timeStamp - this.at;
    this.frame = now;
    this.at = e.timeStamp;
    this.hold(now[2]);
    // iPhones have a compass of their own, for the upper edge of the device.
    const north = (e as { webkitCompassHeading?: number }).webkitCompassHeading;
    if (typeof north === 'number' && north >= 0) this.heading = (north + this.angle + 360) % 360;
    else if (e.absolute) this.north(e);
    // After a pause, nobody knows what happened in between.
    if (!was || gap > 500) return;
    // The small turn from the one to the other, about each axis of the device.
    const turn = [0, 1, 2].map((i) => {
      const [a, b] = [(i + 1) % 3, (i + 2) % 3];
      return now.reduce((s, _, k) => s + was[k][b] * now[k][a] - was[k][a] * now[k][b], 0) / 2 / DEG;
    }) as Vec;
    // Looking around goes about whatever is upright, so it does not matter how the device is held.
    this.moved[0] -= dot(turn, now[2]);
    this.moved[1] -= this.seen(turn)[0];
  }
  private north(e: DeviceOrientationEvent): void {
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const [east, north] = frameOf(e.alpha, e.beta, e.gamma);
    // Held flat it is where the upper edge points, held upright it is behind the screen.
    const ahead = (v: Vec) => { const s = this.seen(v); return s[1] - s[2]; };
    this.heading = (Math.atan2(ahead(east), ahead(north)) / DEG + 360) % 360;
  }
  private shove(e: DeviceMotionEvent): void {
    const g = vec(e.accelerationIncludingGravity);
    if (g && !this.frame && performance.now() - this.since > 300) {
      // No gyroscope. Gravity alone still tells how the device leans, only later.
      const o = this.gravity ?? g, l = (this.gravity = o.map((v, i) => v + (g[i] - v) * 0.15) as Vec), d = Math.hypot(...l);
      if (d > 1) { this.sign ||= /iPhone|iPad|Mac OS/.test(navigator.userAgent) ? -1 : 1; this.hold(l.map((v) => (v * this.sign) / d) as Vec); }
    }
    if (!this.up) return;
    // Held still, all there is points up. Where it points down, everything is told the other way round.
    if (g && this.frame && Math.abs(Math.hypot(...g) - 9.8) < 1.5) { const d = dot(g, this.up); if (Math.abs(d) > 7) this.sign = Math.sign(d); }
    if (!this.sign) return;
    const a = vec(e.acceleration) ?? g?.map((v, i) => v - 9.81 * this.sign * this.up![i]) as Vec | undefined;
    if (!a) return;
    const [x, y, z] = this.seen(a.map((v) => v * this.sign) as Vec);
    this.push = { x, y: -y, z };
    if (Math.hypot(x, y, z) < JOLT) return;
    const { jolt } = this;
    if (!jolt || e.timeStamp - jolt.t > BACK) this.jolt = { v: a, t: e.timeStamp };
    else if (dot(jolt.v, a) < 0) { this.shook = true; this.jolt = null; }
  }

  private hold(up: Vec): void {
    this.up = up;
    const angle = (screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0);
    // Turned to the other side it is held just as steeply, but straight.
    if (angle !== this.angle) { this.angle = angle; this.roll = 0; this.frame = null; }
    if (!this.levelled) this.level(); else this.lay();
    this.felt?.();
    this.felt = null;
  }
  private lay(): void {
    const [ux, uy, uz] = this.seen(this.up!);
    // Seen from the middle, so that one can lean both ways from any grip, even lying down.
    const x = asin(-ux) - this.roll, y = asin(uy * Math.cos(this.pitch) - uz * Math.sin(this.pitch)), d = Math.hypot(x, y);
    const k = d > DEAD ? Math.min(1, (d - DEAD) / Math.max(1, this.full - DEAD)) / d : 0;
    this.tilt = { x: x * k, y: y * k };
  }
  /** From the axes of the device to those of the screen, x to the right and y up. */
  private seen([x, y, z]: Vec): Vec {
    const c = Math.cos(this.angle * DEG), s = Math.sin(this.angle * DEG);
    return [x * c - y * s, x * s + y * c, z];
  }
}

function vec(a: DeviceMotionEventAcceleration | null): Vec | null { return a && a.x !== null && a.y !== null && a.z !== null ? [a.x, a.y, a.z] : null; }

/** The three angles are turns about z, then x, then y. */
function frameOf(alpha: number, beta: number, gamma: number): Frame {
  const [a, b, c] = [alpha * DEG, beta * DEG, gamma * DEG];
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [
    [ca * cc - sa * sb * sc, -sa * cb, ca * sc + sa * sb * cc],
    [sa * cc + ca * sb * sc, ca * cb, sa * sc - ca * sb * cc],
    [-cb * sc, sb, cb * cc],
  ];
}
