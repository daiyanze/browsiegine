import { away, onAway } from './away';
import { awake } from './wake';

/** So long nothing has to be heard before the sound card may rest. */
const QUIET = 20;
/** The same while the page is out of sight, and how much longer what is heard just then may go on. */
const AWAY = 0.1;
const LAST = 1;

/**
 * A sound card that is on takes power even when nothing is played. This turns it off after a while of silence and on
 * again for the next sound. Out of sight it does not wait for that while. What is played in the meantime waits for it and is not lost.
 */
export class Quiet {
  /** When the last sound ends, in the time of the card. */
  private end = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private rests = false;
  /** Until when it may still be on its way back, in ms. */
  private rises = 0;

  private unhear: () => void;

  constructor(private c: AudioContext, private secs = QUIET) { this.unhear = onAway(this.left); this.look(this.calm); }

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
  close(): void { clearTimeout(this.timer); this.unhear(); this.c.close().catch(() => {}); }

  /** How long a silence has to be now. */
  private get calm(): number { return away() ? AWAY : this.secs; }
  /** Out of sight or back. What begins from now on is heard to its end even there, such as a call that it is one's turn. */
  private left = (): void => {
    if (this.rests) return;
    if (away()) this.end = Math.min(this.end, this.c.currentTime + LAST);
    clearTimeout(this.timer);
    this.look(this.calm);
  };
  /** A finger that leaves later must not wake what has gone to rest since. */
  private begin = (): void => { if (!this.rests) this.c.resume().catch(() => {}); };
  private rise(): void {
    this.rests = false;
    // A browser may want another press first. Then the sounds until there are let go, or all of them would come at once.
    this.rises = performance.now() + 1000;
    awake(this.c, this.begin);
    this.look(this.calm);
  }
  private look(secs: number): void {
    this.timer = setTimeout(() => {
      const left = this.end + this.calm - this.c.currentTime;
      // Not yet allowed to begin, or the system has taken it: nothing to turn off, but it may come back by itself.
      if (this.c.state !== 'running') return this.look(performance.now() < this.rises ? 0.2 : this.secs);
      if (left > 0.05) return this.look(left);
      this.rests = true;
      this.c.suspend().catch(() => {});
    }, secs * 1000);
  }
}
