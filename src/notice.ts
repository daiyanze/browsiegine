/**
 * What the game tells the player for a moment, such as "Wave 3" or "Not enough wood": one thing at a time, gone
 * by itself after some seconds. What matters less does not wipe out what matters more, and what has time waits
 * its turn.
 *
 * It only says what to show and when. `show` puts it on the page or plays a sound, and gets null when there is nothing
 * left. Who draws on a canvas reads `now` instead. A notice may be a text or anything else, such as a title with a colour.
 */
export class Notice<T = string> {
  /** What is shown, or null. */
  get now(): T | null { return this.at ? this.at.what : null; }
  /** How many seconds it still stays, 0 when there is nothing. For a notice that fades: `Math.min(1, left * 2)`. */
  get left(): number { return this.at ? this.at.secs : 0; }

  private at: { what: T; secs: number; rank: number } | null = null;
  private line: { what: T; secs: number; rank: number }[] = [];

  constructor(private show: (what: T | null) => void = () => {}) {}

  /**
   * Shows something at once, for `secs` seconds; `Infinity` stays until something else comes. It takes the place of
   * what is there, unless that has a higher `rank`: then it is left out, and the answer is false. What waits goes on waiting.
   */
  say(what: T, secs = 2.5, rank = 0): boolean {
    if (this.at && rank < this.at.rank) return false;
    this.put({ what, secs, rank });
    return true;
  }
  /** Shows something when all that was said before is gone, or at once if there is nothing. Never left out. */
  after(what: T, secs = 2.5, rank = 0): void {
    if (this.at) this.line.push({ what, secs, rank });
    else this.put({ what, secs, rank });
  }
  /** Call once a frame. Not while the game is paused, and the notice waits too. */
  step(dt: number): void {
    if (!this.at) return;
    this.at.secs -= dt;
    while (this.at && this.at.secs <= 0) {
      const next = this.line.shift() ?? null;
      // The time that was too much for this one counts for the next.
      if (next) next.secs += this.at.secs;
      this.put(next);
    }
  }
  /** Takes everything away, also what waits. For a new round. */
  clear(): void {
    this.line = [];
    if (this.at) this.put(null);
  }

  private put(next: { what: T; secs: number; rank: number } | null): void {
    this.at = next;
    this.show(next ? next.what : null);
  }
}
