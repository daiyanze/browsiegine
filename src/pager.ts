import type { Controls } from './controls';
import type { PadButton } from './pad';
import { Swipe } from './swipe';

/** How quickly a page comes to rest: in about a third of a second. */
const PULL = 22;
/** Pixels a second from which letting go throws the page on. */
const THROW = 250;
/** How far beyond the first and the last page one can pull at most, in pages. */
const GIVE = 0.4;
const pagers = new WeakMap<Element, Pager>();
/** Those that wait for the keys of the same `Controls`. */
const sharing = new WeakMap<Controls<any>, Set<Pager>>();
/** The pages that an element is on, for a `Menu`. */
export function pagerOf(el: Element | null): Pager | undefined {
  for (; el; el = el.parentElement) { const p = pagers.get(el); if (p) return p; }
  return undefined;
}

/**
 * Pages side by side that one leafs through as in an app: they follow the finger, go on when they are thrown, give a
 * little at either end, and can be caught on the way. The same pages turn with a wheel, with Page Up and Page Down, with the shoulder buttons of a
 * gamepad, and with the arrows or the cross of a `Menu` or `Shell` at the edge of a page. Nobody has to say what the player uses.
 *
 * Each child of `box` is a page, as large as the box. With `draw` the pages may be anything else, such as levels on a canvas.
 */
export class Pager {
  /** Where the picture is, in pages: 1.5 is half way from the second to the third. */
  get at(): number { return this.where; }
  /** The page that is shown, or that it goes to. The first is 0. */
  get page(): number { return this.to; }
  /** How many there are. */
  get pages(): number { return Math.max(1, this.how.of?.() ?? this.box.children.length); }
  /** Whether the pages are moving, by themselves or with a finger. */
  get moving(): boolean { return this.frame !== 0 || this.swipe.busy; }

  private where = 0;
  private to = 0;
  private speed = 0;
  private from = 0;
  private wide = 1;
  private frame = 0;
  private then = 0;
  private wheeled = { event: -Infinity, turn: -Infinity };
  private swipe: Swipe;
  private offs: (() => void)[] = [];

  /**
   * `turn` runs whenever it goes to another page, `hand` says whether the player did it. `of` says how many pages there are, if they are not the children of the box.
   * `draw` shows them instead, with `at` as above; it runs for every picture while something moves, and last with a whole number.
   * `start` is the page to begin with. `on` says whether the player may turn them now; what is hidden never turns. `gap` are pixels between two pages.
   *
   * `controls` lets keyboard and gamepad turn them as the actions `pageBack` and `pageOn`, which hints can show and players can change. `keys` and `pad` are two each, back and on, instead
   * of Page Up, Page Down and the upper shoulder buttons. Without `controls` only the two keys work, and with `keys: false` the game sees to that itself.
   * `wheel` is where the wheel counts, if that is more than the box, or false to leave it to the page. `still` says whether the player wants less motion, if not the system.
   */
  constructor(readonly box: HTMLElement, private how: {
    turn?: (page: number, hand: boolean) => void; of?: () => number; draw?: (at: number) => void; start?: number; on?: () => boolean; gap?: number;
    controls?: Controls<any>; keys?: [string, string] | false; pad?: [PadButton, PadButton]; wheel?: HTMLElement | false; still?: () => boolean;
  } = {}) {
    const { controls, pad = ['l1', 'r1'] } = how, keys = how.keys === undefined ? ['PageUp', 'PageDown'] : how.keys || [];
    this.where = this.to = this.clamp(how.start ?? 0);
    pagers.set(box, this);
    if (!how.draw) box.style.cssText += ';display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);overflow:hidden;overflow:clip';
    this.swipe = new Swipe(box, {
      way: 'x', on: () => this.able,
      grab: () => {
        this.wide = (box.clientWidth || 1) + (how.gap ?? 0);
        // One that has all but arrived is where a tap belongs.
        const caught = Math.abs(this.where - this.to) * this.wide > 12;
        this.from = loose(this.where, this.pages - 1);
        if (caught) this.stop();
        return caught;
      },
      move: (x) => {
        this.stop();
        if (this.pages > 1) this.put(tight(this.from - x / this.wide, this.pages - 1));
      },
      end: (x, _, v) => {
        this.speed = -v / this.wide;
        // A throw goes one page on from where it was going to. Whoever pulls one way and throws the other wants none of it.
        const { where } = this, back = x * v <= 0;
        const to = !x ? this.to : Math.abs(v) < THROW ? Math.round(where) : v < 0 ? (back ? Math.ceil(where) : Math.max(this.to, Math.floor(where)) + 1) : back ? Math.floor(where) : Math.min(this.to, Math.ceil(where)) - 1;
        this.goes(to, true);
      },
    });
    const listen = <K extends keyof WindowEventMap>(el: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void, passive: boolean) => { el.addEventListener(type, fn as any, { passive }); this.offs.push(() => el.removeEventListener(type, fn as any)); };
    if (how.wheel !== false) listen(how.wheel ?? box, 'wheel', (e) => this.roll(e), true);
    if (controls) {
      const all = sharing.get(controls) ?? new Set<Pager>();
      sharing.set(controls, all.add(this));
      this.offs.push(() => all.delete(this));
      (['pageBack', 'pageOn'] as const).forEach((name, i) => controls.add(name, { keys: keys.slice(i, i + 1), pad: [pad[i]!], run: () => { [...all].reverse().find((p) => p.able)?.turn(i ? 1 : -1, true); } }));
    } else if (keys.length) listen(window, 'keydown', (e) => {
      const i = keys.indexOf(e.code);
      if (i < 0 || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !this.able) return;
      e.preventDefault();
      this.turn(i ? 1 : -1, true);
    }, false);
    this.put(this.where);
  }

  /** Goes so many pages on, or back. False at either end. */
  turn(by: number, hand = false): boolean {
    const to = this.clamp(this.to + by);
    return to !== this.to && (this.goes(to, hand), true);
  }
  /** Goes to a page, or with `now` is there at once. */
  go(page: number, now = false): void {
    if (now) { this.stop(); this.swipe.clear(); this.to = this.clamp(page); this.put(this.to); } else this.goes(page, false);
  }
  /** After pages have come or gone. */
  show(): void { if (this.to !== this.clamp(this.to)) this.go(this.to, true); else this.put(this.where); }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { this.go(this.to, true); this.swipe.close(); for (const f of this.offs) f(); this.offs = []; pagers.delete(this.box); }

  private get able(): boolean { return (!this.how.on || this.how.on()) && this.box.getClientRects().length > 0; }
  private clamp(n: number): number { return Math.max(0, Math.min(this.pages - 1, Math.round(n) || 0)); }
  private stop(): void { cancelAnimationFrame(this.frame); this.frame = 0; }
  private goes(page: number, hand: boolean): void {
    const to = this.clamp(page), other = to !== this.to;
    this.to = to;
    if (!this.swipe.busy) this.run();
    // The page is there at once, so that the focus can go to it.
    if (other) this.put(this.where);
    if (other) this.how.turn?.(to, hand);
  }
  private run(): void {
    if (this.how.still?.() ?? matchMedia('(prefers-reduced-motion: reduce)').matches) { this.stop(); this.speed = 0; this.put(this.to); return; }
    this.wide = (this.box.clientWidth || 1) + (this.how.gap ?? 0);
    // Not so fast that it would go past the page.
    const left = this.to - this.where, most = PULL * Math.abs(left);
    this.speed = left * this.speed > 0 ? Math.max(-most, Math.min(most, this.speed)) : this.speed;
    if (this.frame) return;
    this.then = 0;
    this.frame = requestAnimationFrame(this.step);
  }
  /** A spring that does not swing, worked out exactly, so that it is the same on every screen. */
  private step = (now: number): void => {
    const dt = this.then ? Math.min(0.05, (now - this.then) / 1000) : 1 / 60, off = this.where - this.to, c = this.speed + PULL * off, k = Math.exp(-PULL * dt);
    this.then = now;
    const next = (off + c * dt) * k;
    this.speed = (this.speed - PULL * c * dt) * k;
    const there = Math.abs(next) * this.wide < 0.5 && Math.abs(this.speed) * this.wide < 30;
    this.frame = there ? 0 : requestAnimationFrame(this.step);
    if (there) this.speed = 0;
    this.put(there ? this.to : this.to + next);
  };
  private put(at: number): void {
    this.where = at;
    if (this.how.draw) { this.how.draw(at); return; }
    const gap = this.how.gap ?? 0, { children } = this.box;
    for (let i = 0; i < children.length; i++) {
      const e = children[i] as HTMLElement, s = e.style, d = i - at;
      s.gridArea = '1/1';
      s.visibility = Math.abs(d) < 1 || i === this.to ? '' : 'hidden';
      s.translate = d ? `calc(${d * 100}% + ${d * gap}px)` : '';
      e.inert = i !== this.to;
    }
  }
  /** A notch of a mouse is one page. A finger on a touchpad goes on for a while by itself, and that is still the same page. */
  private roll(e: WheelEvent): void {
    const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, { wheeled: w } = this, gap = e.timeStamp - w.event;
    if (!by || e.ctrlKey || !this.able) return;
    w.event = e.timeStamp;
    const notch = e.deltaMode !== 0 || Math.abs(by) >= 100;
    if (e.timeStamp - w.turn < 260 || (!notch && gap < 150)) return;
    w.turn = e.timeStamp;
    this.turn(Math.sign(by), true);
  }
}

/** Beyond the ends it gives less and less. */
function tight(at: number, last: number): number {
  const over = at < 0 ? -at : at - last;
  if (over <= 0) return at;
  const d = (GIVE * over) / (GIVE + over);
  return at < 0 ? -d : last + d;
}
/** The other way round, to go on from where it was caught. */
function loose(at: number, last: number): number {
  const d = at < 0 ? -at : at - last;
  if (d <= 0) return at;
  const over = (GIVE * d) / Math.max(0.01, GIVE - d);
  return at < 0 ? -over : last + over;
}
