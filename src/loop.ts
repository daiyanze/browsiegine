/**
 * The clock of a game. `frame` runs once for every picture. A game whose rules go in fixed steps
 * calls `steps` in there and draws `between` the last two of them; any other game uses `dt` as it is.
 */
export class Loop {
  private owed = 0;
  private before = 0;
  private asked = 0;

  /**
   * `dt` is in seconds and never more than `most`, so that a page that was away does not leap.
   * Something with a time of its own may use `steps` and `reset` without a `frame` and without `start`.
   */
  constructor(private frame: (dt: number) => void = () => {}, readonly hz = 60, private most = 0.1) {}

  start(): void {
    cancelAnimationFrame(this.asked);
    this.before = 0;
    const run = (now: number) => {
      this.asked = requestAnimationFrame(run);
      const dt = this.before ? Math.min(this.most, (now - this.before) / 1000) : 0;
      this.before = now;
      this.frame(dt);
    };
    this.asked = requestAnimationFrame(run);
  }
  stop(): void { cancelAnimationFrame(this.asked); }
  /** After a pause: the time since the last frame does not count. */
  rest(): void { this.before = 0; }
  /** For a new round: no part of a step is left over from the last one. */
  reset(): void { this.owed = 0; }

  /** Runs the rules as often as `dt` asks for. Half of `dt` is slow motion. */
  steps(dt: number, step: () => void): void {
    this.owed += dt * this.hz;
    while (this.owed >= 1) { this.owed--; step(); }
  }
  /** How far the picture is from the last step but one to the last, 0 to 1. */
  get between(): number { return this.owed; }
}
