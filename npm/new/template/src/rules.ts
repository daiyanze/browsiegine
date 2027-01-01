// The rules. They know nothing of the screen, the keys or the clock: one step is a sixtieth of a second.
import { Rng, clamp } from 'syndroo';

/** The size of the field. Everything below is in these units. */
export const W = 640, H = 360;
export const ME = 13, STAR = 15, ROCK = 17;
const SPEED = 4.2;
/** A dash is this many times as fast, for so many steps, and comes back after so many. Rocks do no harm during it. */
const DASH = 2.8, DASH_FOR = 11, DASH_AGAIN = 50;
/** One more rock after so many stars. */
const MORE = 3;

interface Thing { x: number; y: number; oldX: number; oldY: number }
interface Rock extends Thing { vx: number; vy: number }

export class Round {
  me: Thing = { x: W / 2, y: H / 2, oldX: W / 2, oldY: H / 2 };
  star = { x: W * 0.75, y: H * 0.3 };
  rocks: Rock[] = [];
  score = 0;
  over = false;
  /** Steps since the last dash began. */
  since = DASH_AGAIN;
  private way = { x: 1, y: 0 };
  private rng: Rng;

  constructor(seed: number) { this.rng = new Rng(seed); this.addRock(); }

  get dashing(): boolean { return this.since < DASH_FOR; }
  get canDash(): boolean { return this.since >= DASH_AGAIN; }

  /** One step. `x` and `y` are where the player wants to go, with a length from 0 to 1. Returns what happened, for the sounds and the picture. */
  step(x: number, y: number, dash: boolean): 'star' | 'dash' | 'hit' | null {
    const { me, star } = this;
    let what: 'star' | 'dash' | 'hit' | null = null;
    this.since++;
    if (x || y) { const d = Math.hypot(x, y); this.way = { x: x / d, y: y / d }; }
    if (dash && this.canDash) { this.since = 0; what = 'dash'; }
    if (this.dashing) { x = this.way.x * DASH; y = this.way.y * DASH; }
    me.oldX = me.x; me.oldY = me.y;
    me.x = clamp(me.x + x * SPEED, ME, W - ME);
    me.y = clamp(me.y + y * SPEED, ME, H - ME);

    for (const r of this.rocks) {
      r.oldX = r.x; r.oldY = r.y;
      r.x += r.vx; r.y += r.vy;
      if (r.x < ROCK || r.x > W - ROCK) { r.vx = -r.vx; r.x = clamp(r.x, ROCK, W - ROCK); }
      if (r.y < ROCK || r.y > H - ROCK) { r.vy = -r.vy; r.y = clamp(r.y, ROCK, H - ROCK); }
      if (!this.dashing && Math.hypot(r.x - me.x, r.y - me.y) < ROCK + ME - 4) { this.over = true; return 'hit'; }
    }
    if (Math.hypot(star.x - me.x, star.y - me.y) < STAR + ME) {
      this.score++;
      if (this.score % MORE === 0) this.addRock();
      star.x = this.rng.range(40, W - 40);
      star.y = this.rng.range(50, H - 40);
      return 'star';
    }
    return what;
  }

  /** In the corner that is farthest from the player. */
  private addRock(): void {
    const x = this.me.x < W / 2 ? W - ROCK : ROCK, y = this.me.y < H / 2 ? H - ROCK : ROCK;
    const fast = this.rng.range(1.6, 2.6), slant = this.rng.range(0.5, 0.9);
    this.rocks.push({ x, y, oldX: x, oldY: y, vx: (x > W / 2 ? -fast : fast), vy: (y > H / 2 ? -fast : fast) * slant });
  }
}
