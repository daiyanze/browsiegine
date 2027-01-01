/**
 * When to draw less sharp and when sharp again. All of these are guesses until real phones were measured with
 * test/phone/speed.ts, so they are in one place. Times are in milliseconds, waits in seconds.
 */
export const PACE = {
  /** Pictures that take longer than this are slow: fewer than 48 in a second. */
  slow: 21,
  /** One step less sharp, along each side. 0.8 leaves about two thirds of the pixels. */
  step: 0.8,
  /** How long one look at the pace is, in pictures and in time, whichever comes first. */
  frames: 60, span: 1000,
  /** Pictures that do not count after a change, while everything is made anew. */
  settle: 6,
  /** Less sharp has helped if a picture takes at most this share of the time, and sharper has harmed if it takes more than that. */
  helps: 0.9, harms: 1.1,
  /** How long it has to go well before it is tried a step sharper. Each time that fails, twice as long, up to `most`. */
  wait: 8, most: 300,
  /** How long it is left alone after less sharp did not help, also twice as long each time. */
  rest: 30,
};

/**
 * Watches how long pictures take and finds how sharp they can be. It never believes that fewer pixels help, it looks:
 * a phone that saves its battery shows 30 pictures a second however little there is to draw, and a game whose rules take
 * long is not quicker either. There the picture becomes sharp again. What has helped is undone step by step as soon as it can be.
 */
export class Pace {
  private level = 0;
  private state: 'watch' | 'down' | 'up' = 'watch';
  private frames = 0;
  private time = 0;
  private worst = 0;
  private settle = 0;
  private long = false;
  /** Seconds that were watched, and when something last changed, when it last became sharper, and until when it is left alone. */
  private clock = 0;
  private changed = 0;
  private rose = -1e9;
  private idle = 0;
  /** The pace and the level before the try that goes on now. */
  private from = 0;
  private start = 0;
  /** A pace that fewer pixels do not change, so it is as good as it gets. */
  private floor = 0;
  private slow = 0;
  private wait = PACE.wait;
  private rest = PACE.rest;

  /** How sharp, when `top` is the most and `least` the least. */
  share(top: number, least: number): number { return Math.min(top, Math.max(least, top * PACE.step ** this.level)); }

  /** Call for every picture that was drawn, with the time since the one before. `limit` is how many a second the player wants, 0 for all. True when `share` is another one now. */
  tell(ms: number, limit: number, top: number, least: number): boolean {
    // The page was away, or the device is so slow that it happens again and again.
    const away = ms > 250 && !this.long;
    this.long = ms > 250;
    if (!(ms > 0) || away || ms > 2000) return false;
    if (this.settle > 0) { this.settle--; return false; }
    this.time += ms; this.worst = Math.max(this.worst, ms);
    if (++this.frames < PACE.frames && this.time < PACE.span) return false;
    // One that stuck, such as for a new sound, says nothing about the rest.
    const pace = this.frames > 2 ? (this.time - this.worst) / (this.frames - 1) : this.time / this.frames;
    this.clock += this.time / 1000;
    this.frames = this.time = this.worst = 0;
    const was = this.share(top, least), good = Math.max(PACE.slow, limit && 1250 / limit), lowest = was <= least;

    if (this.state === 'up') {
      this.state = 'watch';
      if (pace > Math.max(good, this.from * PACE.harms)) { this.level++; this.wait = Math.min(PACE.most, this.wait * 2); return this.turn(); }
      this.rose = this.clock;
      return false;
    }
    if (this.state === 'down') {
      if (pace <= good) { this.state = 'watch'; return false; }
      if (!lowest) {
        // A screen shows a picture at its next beat, so a small gain may not be seen. All the way down it is.
        do this.level++; while (pace > this.from * PACE.helps && this.share(top, least) > least);
        return this.turn();
      }
      this.state = 'watch';
      this.floor = pace;
      if (pace <= this.from * PACE.helps) return false;
      this.floor = Math.max(pace, this.from);
      this.level = this.start;
      this.idle = this.clock + this.rest;
      this.rest = Math.min(PACE.most, this.rest * 2);
      return this.turn();
    }
    if (pace < this.floor / PACE.harms) this.floor = 0;
    if (pace > Math.max(good, this.floor * PACE.harms)) {
      if (++this.slow < 2 || this.clock < this.idle) return false;
      this.slow = 0;
      if (lowest) { this.floor = pace; return false; }
      // It was sharper for a while, but not for good.
      if (this.clock - this.rose < 30) this.wait = Math.min(PACE.most, this.wait * 2);
      this.state = 'down'; this.from = pace; this.start = this.level++;
      return this.turn();
    }
    this.slow = 0;
    if (!this.level) { if (this.clock - this.rose > 60) this.wait = PACE.wait; return false; }
    if (this.clock - this.changed < this.wait) return false;
    this.state = 'up'; this.from = pace; this.level--;
    // Where `least` cuts the last step short, two levels look about the same.
    while (this.level && this.share(top, least) - was < 0.03) this.level--;
    return this.turn();
  }
  private turn(): true { this.settle = PACE.settle; this.changed = this.clock; return true; }
}
