import { awake } from './wake';

/** So long nothing has to be heard before the sound card may rest. */
const QUIET = 20;

/**
 * A sound card that is on takes power even when nothing is played. This turns it off after a while of silence and on
 * again for the next sound. What is played in the meantime waits for it and is not lost.
 */
export class Quiet {
  /** When the last sound ends, in the time of the card. */
  private end = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private rests = false;
  /** Until when it may still be on its way back, in ms. */
  private rises = 0;

  constructor(private c: AudioContext, private secs = QUIET) { this.look(secs); }

  /** After a press. */
  wake(): void {
    if (this.rests) return this.rise();
    awake(this.c, this.begin);
  }
  /** Whether a sound can begin now. `secs` is how long it takes. */
  play(secs: number): boolean {
    if (this.rests) this.rise();
    if (this.c.state !== 'running' && performance.now() > this.rises) return false;
    this.end = Math.max(this.end, this.c.currentTime + secs);
    return true;
  }
  close(): void { clearTimeout(this.timer); this.c.close().catch(() => {}); }

  /** A finger that leaves later must not wake what has gone to rest since. */
  private begin = (): void => { if (!this.rests) this.c.resume().catch(() => {}); };
  private rise(): void {
    this.rests = false;
    // A browser may want another press first. Then the sounds until there are let go, or all of them would come at once.
    this.rises = performance.now() + 1000;
    awake(this.c, this.begin);
    this.look(this.secs);
  }
  private look(secs: number): void {
    this.timer = setTimeout(() => {
      const left = this.end + this.secs - this.c.currentTime;
      // Not yet allowed to begin, or the system has taken it: nothing to turn off, but it may come back by itself.
      if (this.c.state !== 'running') return this.look(this.secs);
      if (left > 0.05) return this.look(left);
      this.rests = true;
      this.c.suspend().catch(() => {});
    }, secs * 1000);
  }
}
