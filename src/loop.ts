import { picture, watch } from './picture';

/** After these a picture that stands still may have to be drawn again. Another size empties the canvas. */
const STIRS = ['resize', 'visibilitychange', 'focus', 'pointerdown', 'pointerup', 'click', 'keydown', 'keyup'];

/**
 * The clock of a game. `frame` runs once for every picture, or less often if `picture.fps` says so. A game whose rules go in fixed steps
 * calls `steps` in there and draws `between` the last two of them; any other game uses `dt` as it is.
 */
export class Loop {
  private owed = 0;
  private before = 0;
  private asked = 0;
  /** Whether the player or the window has done something since the last `due`, and until when pictures are due. */
  private stirred = true;
  private until = 0;
  private hears = false;
  /** Whether the last frame had a picture, as far as `due` knows. */
  private drew = true;
  private stir = (): void => { this.stirred = true; };

  /**
   * `dt` is in seconds and never more than `most`, so that a page that was away does not leap.
   * Something with a time of its own may use `steps` and `reset` without a `frame` and without `start`.
   */
  constructor(private frame: (dt: number) => void = () => {}, readonly hz = 60, private most = 0.1) {}

  start(): void {
    cancelAnimationFrame(this.asked);
    this.before = 0;
    let next = 0;
    const run = (now: number) => {
      this.asked = requestAnimationFrame(run);
      const gap = picture.limit && 1000 / picture.limit;
      // The clock of the screen is not exact: one that shows just as many as wanted leaves none out.
      if (gap && now < next - Math.min(1, gap / 8)) return;
      next = Math.max(now, Math.min(next, now) + gap);
      const gone = this.before ? now - this.before : 0, dt = Math.min(this.most, gone / 1000);
      this.before = now;
      if (gone && this.drew) watch.drawn?.(gone);
      this.drew = true;
      this.frame(dt);
    };
    this.asked = requestAnimationFrame(run);
  }
  stop(): void {
    cancelAnimationFrame(this.asked);
    if (this.hears) for (const e of STIRS) removeEventListener(e, this.stir, true);
    this.hears = false;
  }
  /** After a pause: the time since the last frame does not count. */
  rest(): void { this.before = 0; }
  /** For a new round: no part of a step is left over from the last one. */
  reset(): void { this.owed = 0; }

  /** Runs the rules as often as `dt` asks for. Half of `dt` is slow motion. */
  steps(dt: number, step: () => void): void {
    this.owed += dt * this.hz;
    while (this.owed >= 1) { this.owed--; step(); }
  }
  /**
   * Whether this frame needs a picture, for a game that stays in sight while it stands still, such as behind a pause:
   * drawing the same thing again and again takes as much power as playing. `moves` is whether anything can move now.
   * If not, it still says yes for half a second, and again for that long after the window has changed or something was
   * pressed. Ask it once a frame, in the `frame` of a loop that was started.
   */
  due(moves: boolean): boolean {
    if (!this.hears) { this.hears = true; for (const e of STIRS) addEventListener(e, this.stir, true); }
    if (moves || this.stirred) { this.until = this.before + 500; this.stirred = false; }
    return (this.drew = this.before <= this.until);
  }
  /** How far the picture is from the last step but one to the last, 0 to 1. */
  get between(): number { return this.owed; }
}
