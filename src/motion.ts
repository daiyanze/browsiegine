import { SenseError } from './sense';

/** Degrees that count as holding still, and that count as tilted all the way unless the game says so. */
const DEAD = 2;
const FULL = 25;
/** Pushed harder than this, in m/s², and back again within so many milliseconds is a shake. */
const JOLT = 13;
const BACK = 500;
const DEG = Math.PI / 180;
/** A swing is measured over this many milliseconds, because single events come too unevenly. One is over at this share of its top speed. */
const SPAN = 24;
const PAST = 0.85;
/** Up and down the wrist is slower than to the sides, so this share of the speed is enough there. */
const STEEP = 0.65;
/** Going back to where a swing began, within so many milliseconds and slower than this share of it, is no other swing. */
const RETURN = 700;
const WEAK = 0.6;
/** Whoever swings upwards lifts the whole device and hardly turns it, so the way of the hand counts as if it swept along this far away, in m. */
const ARM = 0.4;
/** What is known of the speed of the hand fades within so many seconds, because it is added up from pushes and would run away. */
const FADE = 0.5;

type Vec = [x: number, y: number, z: number];
/** The axes of the ground, east, north and up, as the device sees them. */
type Frame = [Vec, Vec, Vec];
/** A swing with the device in hand, like that of a racket. */
export interface Swing {
  /** Which way its upper edge went, with a length of 1: right and down are positive, seen from where it pointed at `level`. */
  x: number; y: number;
  /** How fast it swept along at its fastest, in degrees a second, with how fast the hand moved counted in. A flick of the wrist has about 400, a hard swing 1000 and more. */
  speed: number;
  /** How many milliseconds ago that was. Judge the swing by where things were then, not by where they are now. */
  ago: number;
}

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
  /**
   * Where the upper edge points, in degrees from where it pointed at `level`: right and down are positive. For a phone
   * that is held like a pointer or a racket. It stays 0 without a gyroscope, and drifts, so call `level` now and then.
   */
  point = { x: 0, y: 0 };
  /** From how many degrees a second on it is a swing. Two thirds of it are enough for one that goes up or down. */
  brisk = 250;
  private frame: Frame | null = null;
  /** Where the upper edge pointed lately, as east, north and up. */
  private tips: { v: Vec; t: number }[] = [];
  /** What was straight ahead at `level`, as east and north, and how steeply the upper edge pointed up. */
  private ahead: [number, number] = [0, 1];
  private steep = 0;
  /** The swing that is on, and the last one while it has not quite ended. */
  private top: { x: number; y: number; speed: number; t: number } | null = null;
  /** How fast the hand moves to the east, north and up, in m/s, and when it was last pushed. */
  private hand: Vec = [0, 0, 0];
  private pushed = 0;
  private spent: { x: number; y: number } | null = null;
  private swing: { x: number; y: number; speed: number; t: number } | null = null;
  private latest: { x: number; y: number; speed: number; t: number } | null = null;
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
    if (!this.frame) return;
    // Held upright, what is ahead is behind the screen.
    const [east, north, up] = this.frame, axis = Math.abs(up[1]) < 0.87 ? 1 : 2, k = axis === 1 ? 1 : -1;
    const d = Math.hypot(east[axis], north[axis]) || 1;
    this.ahead = [(east[axis] * k) / d, (north[axis] * k) / d];
    this.steep = asin(up[1]);
    // The way of the last one was seen from elsewhere.
    this.latest = null;
    this.aim([east[1], north[1], up[1]]);
  }
  /** How far the device was turned since the last time, in degrees: to the right and down. For aiming and looking around. */
  turned(): [dx: number, dy: number] { const m = this.moved; this.moved = [0, 0]; return m; }
  /** Whether it was shaken since the last time. */
  shaken(): boolean { const s = this.shook; this.shook = false; return s; }
  /** The last swing since the last time, or null. It is told as soon as it slows down, see `brisk`. Needs a gyroscope. */
  swung(): Swing | null {
    const s = this.swing;
    this.swing = null;
    return s && { x: s.x, y: s.y, speed: s.speed, ago: Math.max(0, performance.now() - s.t) };
  }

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
    this.tips = [];
    this.top = this.swing = this.latest = null;
    this.spent = null;
    this.hand = [0, 0, 0];
    this.point = { x: 0, y: 0 };
    this.tilt = { x: 0, y: 0 };
    this.push = { x: 0, y: 0, z: 0 };
  }

  private lean(e: DeviceOrientationEvent): void {
    if (e.beta === null || e.gamma === null) return;
    const now = frameOf(e.alpha ?? 0, e.beta, e.gamma), was = this.frame, gap = e.timeStamp - this.at;
    this.frame = now;
    this.at = e.timeStamp;
    this.hold(now[2]);
    this.sweep([now[0][1], now[1][1], now[2][1]], e.timeStamp);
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
  /** `tip` is where the upper edge points, as east, north and up. */
  private aim(tip: Vec): void {
    const [e, n] = this.ahead;
    // Lifted past upright it leans back over the player. That is further up, not behind.
    const on = tip[0] * e + tip[1] * n, over = on < 0 && Math.abs(tip[2]) > 0.5, high = asin(tip[2]);
    this.point = { x: Math.atan2(tip[0] * n - tip[1] * e, over ? -on : on) / DEG, y: this.steep - (over ? Math.sign(high) * 180 - high : high) };
  }
  /** Looks for a swing. How the device is turned about its own length does not matter, so any grip will do. */
  private sweep(tip: Vec, t: number): void {
    this.aim(tip);
    const { tips, top } = this;
    if (tips.length && t - tips[tips.length - 1].t > 500) { tips.length = 0; this.top = null; this.spent = null; }
    tips.push({ v: tip, t });
    // The newest that is old enough, and nothing older.
    while (tips.length > 1 && t - tips[1].t >= SPAN) tips.shift();
    const old = tips[0], gap = t - old.t;
    if (gap < SPAN || gap > 150) return;
    const [e, n] = this.ahead, d = tip.map((v, i) => v - old.v[i]) as Vec, o = old.v;
    // Sideways is across where it points, or across what is ahead if it points steeply up or down, where that means little.
    const flat = Math.hypot(o[0], o[1]), own = flat > 0.5 && o[0] * e + o[1] * n > 0, [a, b] = own ? [o[0] / flat, o[1] / flat] : [e, n];
    // In radians a second: how the edge sweeps along, and how the hand goes sideways, up and down. A stab at the screen is none.
    // Up is a turn and not a gain in height, which would become a loss as soon as the edge is past upright.
    const turn = (2 * asin(Math.hypot(...d) / 2) * DEG) / (Math.hypot(...d) || 1) / (gap / 1000), h = this.hand;
    const x = (d[0] * b - d[1] * a) * turn + (h[0] * n - h[1] * e) / ARM;
    const y = (o[2] * (d[0] * a + d[1] * b) - (o[0] * a + o[1] * b) * d[2]) * turn - h[2] / ARM;
    const far = Math.hypot(x, y) || 1, speed = far / DEG;
    const { spent, latest } = this, enough = this.brisk * (STEEP + (1 - STEEP) * Math.abs(x / far));
    // It ends when it is slow, or goes the other way: whoever draws back does not wait before the swing itself.
    if (spent) { if (speed >= enough * 0.6 && x * spent.x + y * spent.y >= 0) return; this.spent = null; }
    if (top ? speed > top.speed : speed >= enough) this.top = { x: x / far, y: y / far, speed, t: t - gap / 2 };
    else if (top && speed < top.speed * PAST) {
      const back = latest && top.t - latest.t < RETURN && top.speed < latest.speed * WEAK && top.x * latest.x + top.y * latest.y < -0.5;
      if (!back) this.swing = this.latest = top;
      this.top = null;
      this.spent = top;
    }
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
    const real = a.map((v) => v * this.sign) as Vec, [x, y, z] = this.seen(real);
    if (this.frame) {
      const dt = Math.min(0.05, Math.max(0, (e.timeStamp - this.pushed) / 1000)), k = Math.exp(-dt / FADE);
      this.hand = this.hand.map((v, i) => (v + dot(real, this.frame![i]) * dt) * k) as Vec;
    }
    this.pushed = e.timeStamp;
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
