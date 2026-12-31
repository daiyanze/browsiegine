/** Turns how much of the time is over, 0 to 1, into how much of the way is done. */
export type Ease = (k: number) => number;

/** Begins at 0 and ends at 1 exactly, also when the time is not up yet or long over. */
const ends = (f: Ease): Ease => (k) => (k <= 0 ? 0 : k >= 1 ? 1 : f(k));

/** Ways to get from one place to another. They may also be used without a `Tween`: `ease.out(t / 0.3)`. */
export const ease = {
  /** Always as fast. */
  line: ends((k) => k),
  /** Slow at first. For what leaves. */
  in: ends((k) => k ** 3),
  /** Slow at the end. For what slides in. */
  out: ends((k) => 1 - (1 - k) ** 3),
  /** Slow at both ends. For what goes from one place to another. */
  both: ends((k) => (k < 0.5 ? 4 * k ** 3 : 1 - 4 * (1 - k) ** 3)),
  /** Goes a little too far and comes back. For what pops up. */
  back: ends((k) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2),
  /** Drops and bounces a few times. */
  bounce: ends((k) => {
    for (const [end, middle, low] of [[1, 0, 0], [2, 1.5, 0.75], [2.5, 2.25, 0.9375]]) if (k * 2.75 < end) return 7.5625 * (k - middle / 2.75) ** 2 + low;
    return 7.5625 * (k - 2.625 / 2.75) ** 2 + 0.984375;
  }),
  /** Swings to and fro until it rests. */
  spring: ends((k) => 1 + 2 ** (-10 * k) * Math.sin((k * 10 - 0.75) * ((Math.PI * 2) / 3))),
};

/** What lies `k` of the way from `a` to `b`. */
export function mix(a: number, b: number, k: number): number { return a + (b - a) * k; }

/** A number that takes its time: how far a panel has slid in, how big a word is, how dark it is. */
export class Tween {
  private from: number;
  private t = 0;
  private legs: { to: number; secs: number; way: Ease; wait: number }[] = [];

  /** `now` is the number at any moment. */
  constructor(public now = 0) { this.from = now; }

  /** Goes to `to` in `secs` seconds, after `wait` more. It leaves from where it is, so that nothing leaps, and forgets where it was going. */
  to(to: number, secs: number, way: Ease = ease.out, wait = 0): this {
    this.legs = [];
    this.from = this.now;
    this.t = 0;
    return this.after(to, secs, way, wait);
  }
  /** The same, but only once it has arrived where it is going. */
  after(to: number, secs: number, way: Ease = ease.out, wait = 0): this {
    if (!this.legs.length) { this.from = this.now; this.t = 0; }
    this.legs.push({ to, secs, way, wait });
    return this;
  }
  /** Is there at once and stays. */
  set(now: number): this { this.legs = []; this.now = now; return this; }

  /** Call once a frame, with 0 while the game waits. Gives the number. */
  step(dt: number): number {
    this.t += dt;
    while (this.legs.length) {
      const { to, secs, way, wait } = this.legs[0], t = this.t - wait;
      if (t < secs) { if (t > 0) this.now = mix(this.from, to, way(t / secs)); break; }
      this.now = this.from = to;
      this.t = t - secs;
      this.legs.shift();
    }
    return this.now;
  }
  /** Whether it has arrived. */
  get done(): boolean { return !this.legs.length; }
}
