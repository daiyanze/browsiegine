import type { Side } from './controls';
import { FIELD } from './typing';

/** Pixels that a finger may shake in a tap. What goes further is no tap any more. */
const SHAKE = 10;
/** Pixels until it is clear which way it goes. */
const FAR = 30;

/**
 * One finger that goes over an element. It tells a tap from a swipe, so that whoever swipes never presses what
 * the finger happened to be on, and gives the way and the speed. Two fingers are neither.
 *
 * It sets `touch-action` of the element, unless that is `none` already, or the browser would scroll with the same finger.
 */
export class Swipe {
  /** Whether a finger is moving it now. */
  get busy(): boolean { return this.mine; }

  private id: number | null = null;
  /** Whether the finger that is down has become a swipe, and whether it was nothing of ours. */
  private mine = false;
  private lost = false;
  private told = false;
  private x = 0;
  private y = 0;
  /** Where it was last, when, and how fast, in pixels a second. */
  private lx = 0;
  private ly = 0;
  private at = 0;
  private vx = 0;
  private vy = 0;
  /** Until when a click is only what is left of a swipe. */
  private deaf = -1;
  private offs: (() => void)[] = [];
  private follows: (() => void)[] = [];

  /**
   * `way` is 'x' where only to the left and right counts, so that the page still scrolls up and down, 'y' the other way round.
   *
   * `swipe` runs once for each swipe, as soon as its side is clear. `move` runs all along with how far the finger is from where it
   * came down, and `end` with that and the speed in pixels a second; both are 0 where the swipe was broken off, such as by a second finger.
   * `grab` runs when a finger comes down; where it gives true it is a swipe at once, for what is moving and has to be caught.
   * While `on` gives false nothing counts.
   */
  constructor(private el: HTMLElement, private how: {
    way?: 'x' | 'y'; on?: () => boolean; grab?: () => boolean;
    swipe?: (side: Side) => void; move?: (x: number, y: number) => void; end?: (x: number, y: number, vx: number, vy: number) => void;
  }) {
    const was = el.style.touchAction;
    if (getComputedStyle(el).touchAction !== 'none') el.style.touchAction = how.way === 'x' ? 'pan-y' : how.way === 'y' ? 'pan-x' : 'none';
    this.offs.push(() => { el.style.touchAction = was; });
    this.listen(this.offs, el, 'touchstart', (e) => this.down(e));
    // What is left of a swipe is no press. A key or a program clicks without a finger.
    const click = (e: MouseEvent) => { if (!e.isTrusted || !e.detail || e.timeStamp > this.deaf) return; this.deaf = -1; e.preventDefault(); e.stopPropagation(); };
    el.addEventListener('click', click, true);
    this.offs.push(() => el.removeEventListener('click', click, true));
  }

  /** Forgets the finger that is down. `end` does not run. */
  clear(): void { if (this.id === null) return; const { mine } = this; this.mine = false; this.up(true, 0); if (mine) this.deaf = Infinity; }
  close(): void { this.clear(); for (const f of this.offs) f(); this.offs = []; }

  private listen(to: (() => void)[], el: EventTarget, type: string, fn: (e: TouchEvent) => void): void {
    const f = fn as (e: Event) => void;
    el.addEventListener(type, f, { passive: false });
    to.push(() => el.removeEventListener(type, f));
  }
  private down(e: TouchEvent): void {
    // A finger whose end never arrived must not hold anything for ever.
    if (this.id !== null && !Array.from(e.touches).some((t) => t.identifier === this.id)) this.up(true, 0);
    if (this.id !== null) { if (this.mine) this.deaf = Infinity; this.up(true, e.timeStamp); return; }
    this.deaf = -1;
    if (e.touches.length !== 1 || (this.how.on && !this.how.on()) || (e.target as Element).closest(FIELD)) return;
    const t = e.touches[0]!;
    this.id = t.identifier;
    this.x = this.lx = t.clientX; this.y = this.ly = t.clientY;
    this.at = e.timeStamp;
    this.vx = this.vy = 0;
    this.lost = this.told = false;
    this.mine = !!this.how.grab?.();
    // They go to where the finger came down, also when that has left the page meanwhile.
    const { target } = e;
    this.listen(this.follows, target!, 'touchmove', (m) => this.go(m));
    // A phone that is busy tells of few moves, or of none, and how far it really went only here.
    this.listen(this.follows, target!, 'touchend', (m) => { const t = this.of(m); if (t) { if (t.clientX !== this.lx || t.clientY !== this.ly) this.go(m); if ((this.mine || this.lost) && m.cancelable) m.preventDefault(); this.up(false, m.timeStamp); } });
    this.listen(this.follows, target!, 'touchcancel', (m) => { if (this.of(m)) this.up(true, m.timeStamp); });
  }
  private of(e: TouchEvent): Touch | undefined { return Array.from(e.changedTouches).find((t) => t.identifier === this.id); }
  private go(e: TouchEvent): void {
    const t = this.of(e), { way } = this.how;
    if (!t) return;
    const x = t.clientX - this.x, y = t.clientY - this.y, ax = Math.abs(x), ay = Math.abs(y);
    if (!this.mine && !this.lost) {
      if (Math.max(ax, ay) < SHAKE) return;
      if ((way === 'x' && ay > ax) || (way === 'y' && ax > ay)) { this.lost = true; return; }
      this.mine = true;
    }
    if (this.lost) return;
    if (e.cancelable) e.preventDefault();
    const dt = (e.timeStamp - this.at) / 1000;
    if (dt > 0) {
      // The newest counts most. A single late event must not decide.
      const k = 1 - Math.exp(-dt / 0.025);
      this.vx += ((t.clientX - this.lx) / dt - this.vx) * k;
      this.vy += ((t.clientY - this.ly) / dt - this.vy) * k;
      this.lx = t.clientX; this.ly = t.clientY; this.at = e.timeStamp;
    }
    this.how.move?.(x, y);
    const far = way === 'x' ? ax : way === 'y' ? ay : Math.max(ax, ay);
    if (this.told || far < FAR) return;
    this.told = true;
    this.how.swipe?.(way === 'y' || (!way && ay > ax) ? (y < 0 ? 'up' : 'down') : x < 0 ? 'left' : 'right');
  }
  private up(broken: boolean, now: number): void {
    const { mine } = this;
    for (const f of this.follows) f();
    this.follows = [];
    this.id = null;
    this.mine = false;
    if (mine || this.lost) this.deaf = Math.max(this.deaf, now + 400);
    if (!mine) return;
    // Who stops before letting go does not throw.
    const thrown = !broken && now - this.at < 80;
    this.how.end?.(broken ? 0 : this.lx - this.x, broken ? 0 : this.ly - this.y, thrown ? this.vx : 0, thrown ? this.vy : 0);
  }
}
