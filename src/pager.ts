import type { Controls } from './controls';
import { clamp } from './math';
import type { PadButton } from './pad';
import { Swipe } from './swipe';

/** How quickly a page comes to rest: in about a third of a second. */
const PULL = 22;
/** Pixels a second from which letting go throws the page on. */
const THROW = 250;
/** How far beyond the first and the last page one can pull at most, in pages. */
const GIVE = 0.4;
/** How much of a list one turn goes on, so that what was cut off at the edge is seen whole. */
const STEP = 0.85;
/** Pixels that a list has to be pulled down to be loaded anew. */
const PULLED = 60;
/** Seconds in which a thrown list loses most of its speed, as on an iPhone, and the pixels a second from which it counts as thrown. */
const COAST = 0.5;
const FLUNG = 150;
/** How quickly one that runs against its end comes back. */
const BOUNCE = 12;
const pagers = new WeakMap<Element, Pager>();
/** Those that wait for the keys of the same `Controls`. */
const sharing = new WeakMap<Controls<any>, Set<Pager>>();
/** The pages that an element is on, for a `Menu`, or those of them that turn that way. */
export function pagerOf(el: Element | null, way?: 'x' | 'y'): Pager | undefined {
  for (; el; el = el.parentElement) { const p = pagers.get(el); if (p && (!way || (p.way === way && !p.list))) return p; }
  return undefined;
}

type Way = 'x' | 'y';
/**
 * Pages side by side that one leafs through as in an app: they follow the finger, go on when they are thrown, give a
 * little at either end, and can be caught on the way. The same pages turn with a wheel, with Page Up and Page Down, with the shoulder buttons of a
 * gamepad, and with the arrows or the cross of a `Menu` or `Shell` at the edge of a page. Nobody has to say what the player uses.
 *
 * Each child of `box` is a page, as large as the box. With `draw` the pages may be anything else, such as levels on a canvas.
 *
 * With `way: 'y'` they lie one below the other. With `list` the box is one long list instead that scrolls freely under the finger, and the wheel; the keys and buttons
 * then go on by a screen, `page` counts these screens, and the list can grow at its end and be pulled down to be loaded anew.
 */
export class Pager {
  /** Where the picture is, in pages: 1.5 is half way from the second to the third. */
  get at(): number { return this.where; }
  /** The page that is shown, or that it goes to. The first is 0. */
  get page(): number { return this.to; }
  /** How many there are. */
  get pages(): number { return this.list ? 1 + Math.ceil(Math.max(0, this.last - 0.02)) : Math.max(1, this.how.of?.() ?? this.box.children.length); }
  /** Whether the pages are moving, by themselves or with a finger. */
  get moving(): boolean { return this.frame !== 0 || this.coasts || !!this.swipe?.busy; }
  /** Which way they turn: 'x' to the side, 'y' up and down. */
  readonly way: Way;
  /** Whether it is a list that scrolls. */
  readonly list: boolean;

  private where = 0;
  private to = 0;
  /** Where the picture comes to rest. In a list that may be between two pages. */
  private goal = 0;
  private speed = 0;
  private from = 0;
  private wide = 1;
  private frame = 0;
  private then = 0;
  private wheeled = { event: -Infinity, turn: -Infinity };
  private swipe: Swipe | null = null;
  /** Whether more of the list is on its way, and whether there is none. */
  private asking = false;
  private whole = false;
  private loading = false;
  /** Looks after a list from a touch until it is still: whether it does, whether a finger is on it, and whether this moves it. */
  private watch = 0;
  private touched = false;
  private coasts = false;
  /** Pixels that it has run beyond its end. */
  private over = 0;
  private offs: (() => void)[] = [];

  /**
   * `turn` runs whenever it goes to another page, `hand` says whether the player did it. `of` says how many pages there are, if they are not the children of the box.
   * `draw` shows them instead, with `at` as above; it runs for every picture while something moves, and last with a whole number.
   * `start` is the page to begin with. `on` says whether the player may turn them now; what is hidden never turns. `gap` are pixels between two pages.
   *
   * `controls` lets keyboard and gamepad turn them as the actions `pageBack` and `pageOn`, which hints can show and players can change. `keys` and `pad` are two each, back and on, instead
   * of Page Up, Page Down and the upper shoulder buttons. Without `controls` only the two keys work, and with `keys: false` the game sees to that itself.
   * `list` begins at the top and goes down, unless `way` is 'x'. `more` runs when its end comes near, and not again before its promise is settled; it gives false when that was all. `fresh` runs when the player pulls it
   * down at its top, or with `controls` uses the action `pageFresh`, and the list stays down until its promise is settled. `pull` tells how far it is pulled, 1 from where letting go counts and while it loads.
   * `wheel` is where the wheel counts, if that is more than the box, or false to leave it to the page. `still` says whether the player wants less motion, if not the system.
   */
  constructor(readonly box: HTMLElement, private how: {
    turn?: (page: number, hand: boolean) => void; of?: () => number; draw?: (at: number) => void; start?: number; on?: () => boolean; gap?: number;
    controls?: Controls<any>; keys?: [string, string] | false; pad?: [PadButton, PadButton]; wheel?: HTMLElement | false; still?: () => boolean;
    way?: Way; list?: boolean; more?: () => unknown; fresh?: () => unknown; pull?: (by: number) => void;
  } = {}) {
    const { controls, pad = ['l1', 'r1'] } = how, keys = how.keys === undefined ? ['PageUp', 'PageDown'] : how.keys || [];
    this.list = !!how.list;
    this.way = how.way ?? (how.list ? 'y' : 'x');
    this.measure();
    this.to = this.clamp(how.start ?? 0);
    this.where = this.goal = this.list ? Math.min(this.to, this.last) : this.to;
    pagers.set(box, this);
    if (this.list) box.style.cssText += `;overflow-${this.way}:auto;overscroll-behavior:contain;touch-action:pan-${this.way}`;
    else if (!how.draw) box.style.cssText += ';display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);overflow:hidden;overflow:clip';
    if (!this.list) this.swipe = new Swipe(box, {
      way: this.way, on: () => this.able,
      grab: () => {
        this.measure();
        // One that has all but arrived is where a tap belongs.
        const caught = Math.abs(this.where - this.to) * this.wide > 12;
        this.from = loose(this.where, this.pages - 1);
        if (caught) this.stop();
        return caught;
      },
      move: (x, y) => {
        this.stop();
        if (this.pages > 1) this.put(tight(this.from - (this.way === 'x' ? x : y) / this.wide, this.pages - 1));
      },
      end: (dx, dy, vx, vy) => {
        const [x, v] = this.way === 'x' ? [dx, vx] : [dy, vy];
        this.speed = -v / this.wide;
        // A throw goes one page on from where it was going to. Whoever pulls one way and throws the other wants none of it.
        const { where } = this, back = x * v <= 0;
        const to = !x ? this.to : Math.abs(v) < THROW ? Math.round(where) : v < 0 ? (back ? Math.ceil(where) : Math.max(this.to, Math.floor(where)) + 1) : back ? Math.floor(where) : Math.min(this.to, Math.ceil(where)) - 1;
        this.goes(to, true);
      },
    });
    const listen = <K extends keyof WindowEventMap>(el: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void, passive: boolean) => { el.addEventListener(type, fn as any, { passive }); this.offs.push(() => el.removeEventListener(type, fn as any)); };
    if (this.list) this.scrolls(listen);
    else if (how.wheel !== false) listen(how.wheel ?? box, 'wheel', (e) => this.roll(e), true);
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
    if (this.list && how.fresh) controls?.add('pageFresh', { keys: ['KeyR'], pad: ['west'], run: () => { if (this.able) void this.fresh(); } });
    this.put(this.where);
    this.grow();
  }

  /** Goes so many pages on, or back. False at either end. */
  turn(by: number, hand = false): boolean {
    if (this.list) this.measure();
    const { where, moving } = this, to = this.clamp((!this.list || moving ? this.to : by > 0 ? Math.floor(where + 0.05) : Math.ceil(where - 0.05)) + by);
    if (this.list && Math.abs(Math.min(to, this.last) - this.goal) * this.wide < 1) return false;
    return (this.list || to !== this.to) && (this.leave(hand), this.goes(to, hand), true);
  }
  /** Goes to a page, or with `now` is there at once. */
  go(page: number, now = false): void {
    if (now) { this.stop(); this.measure(); this.swipe?.clear(); this.to = this.clamp(page); this.goal = this.list ? Math.min(this.to, this.last) : this.to; this.put(this.goal); } else this.goes(page, false);
  }
  /** After pages have come or gone. */
  show(): void { if (this.list) { this.whole = false; this.measure(); this.scrolled(false); this.grow(); } else if (this.to !== this.clamp(this.to)) this.go(this.to, true); else this.put(this.where); }
  /** Scrolls a list so far that an element of it is seen. */
  see(el: Element): void {
    if (!this.list) return;
    this.measure();
    const a = this.box.getBoundingClientRect(), b = el.getBoundingClientRect(), y = this.way === 'y', now = this.where * this.wide, pad = 8;
    const from = (y ? b.top - a.top : b.left - a.left) + this.scroll - pad, to = from + (y ? b.height : b.width) + 2 * pad, view = this.view;
    const at = this.frame ? this.goal * this.wide : now, want = from < at ? from : to > at + view ? to - view : at;
    if (want !== at) this.glide(clamp(want / this.wide, 0, this.last), false);
  }
  /** Whether an element of a list is seen, or will be when it has come to rest. */
  shows(el: Element): boolean {
    const a = this.box.getBoundingClientRect(), b = el.getBoundingClientRect(), y = this.way === 'y', from = (y ? b.top - a.top : b.left - a.left) + this.scroll - this.goal * this.wide;
    return from > -1 && from + (y ? b.height : b.width) < this.view + 1;
  }
  /** Loads a list anew, as if the player had pulled it down. */
  async fresh(): Promise<void> {
    if (this.loading || !this.how.fresh) return;
    this.loading = true;
    this.pulls(PULLED, true);
    try { await this.how.fresh(); } finally { this.loading = false; this.pulls(0, true); this.show(); }
  }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { if (this.list) this.stop(); else this.go(this.to, true); this.whole = true; this.swipe?.close(); for (const f of this.offs) f(); this.offs = []; pagers.delete(this.box); }

  private get able(): boolean { return (!this.how.on || this.how.on()) && this.box.getClientRects().length > 0; }
  private clamp(n: number): number { return Math.max(0, Math.min(this.pages - 1, Math.round(n) || 0)); }
  private stop(): void { cancelAnimationFrame(this.frame); cancelAnimationFrame(this.watch); this.frame = this.watch = 0; this.coasts = false; if (this.over) this.beyond(0); }
  private beyond(px: number): void { this.over = px; const { style } = this.box, by = `${-px}px`; style.transition = ''; style.translate = !px ? '' : this.way === 'x' ? by : `0 ${by}`; }
  /** All that a list can scroll, in pages, and how far it has, in pixels. */
  private get last(): number { const { box } = this; return Math.max(0, this.way === 'x' ? box.scrollWidth - box.clientWidth : box.scrollHeight - box.clientHeight) / this.wide; }
  private get scroll(): number { return this.way === 'x' ? this.box.scrollLeft : this.box.scrollTop; }
  private get view(): number { return (this.way === 'x' ? this.box.clientWidth : this.box.clientHeight) || 1; }
  private get calm(): boolean { return this.how.still?.() ?? matchMedia('(prefers-reduced-motion: reduce)').matches; }
  private measure(): void { this.wide = this.list ? this.view * STEP : this.view + (this.how.gap ?? 0); }
  private goes(page: number, hand: boolean): void {
    this.measure();
    const to = this.clamp(page);
    this.glide(this.list ? Math.min(to, this.last) : to, hand, to);
  }
  /** In a list what had the focus scrolls away, and the next arrow must not lead back there. */
  private leave(hand: boolean): void {
    const at = this.list && hand ? (this.box.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null : null;
    if (at && at !== this.box && this.box.contains(at)) at.blur();
  }
  private glide(goal: number, hand: boolean, to = this.near(goal)): void {
    const other = to !== this.to;
    this.to = to;
    this.goal = goal;
    if (this.watch) this.stop();
    if (!this.swipe?.busy) this.run();
    // The page is there at once, so that the focus can go to it.
    if (other) this.put(this.where);
    if (other) this.how.turn?.(to, hand);
  }
  private run(): void {
    if (this.calm) { this.stop(); this.speed = 0; this.put(this.goal); return; }
    this.measure();
    // Not so fast that it would go past the page.
    const left = this.goal - this.where, most = PULL * Math.abs(left);
    this.speed = left * this.speed > 0 ? Math.max(-most, Math.min(most, this.speed)) : this.speed;
    if (this.frame) return;
    this.then = 0;
    this.frame = requestAnimationFrame(this.step);
  }
  /** A spring that does not swing, worked out exactly, so that it is the same on every screen. */
  private step = (now: number): void => {
    const dt = this.then ? Math.min(0.05, (now - this.then) / 1000) : 1 / 60, off = this.where - this.goal, c = this.speed + PULL * off, k = Math.exp(-PULL * dt);
    this.then = now;
    const next = (off + c * dt) * k;
    this.speed = (this.speed - PULL * c * dt) * k;
    const there = Math.abs(next) * this.wide < 0.5 && Math.abs(this.speed) * this.wide < 30;
    this.frame = there ? 0 : requestAnimationFrame(this.step);
    if (there) this.speed = 0;
    this.put(there ? this.goal : this.goal + next);
  };
  private put(at: number): void {
    this.where = at;
    if (this.list) { const px = at * this.wide; if (Math.abs(px - this.scroll) >= 0.5) { if (this.way === 'x') this.box.scrollLeft = px; else this.box.scrollTop = px; } return; }
    if (this.how.draw) { this.how.draw(at); return; }
    const gap = this.how.gap ?? 0, { children } = this.box;
    for (let i = 0; i < children.length; i++) {
      const e = children[i] as HTMLElement, s = e.style, d = i - at;
      s.gridArea = '1/1';
      s.visibility = Math.abs(d) < 1 || i === this.to ? '' : 'hidden';
      const by = `calc(${d * 100}% + ${d * gap}px)`;
      s.translate = !d ? '' : this.way === 'x' ? by : `0 ${by}`;
      e.inert = i !== this.to;
    }
  }

  // ---- a list ----
  private near(at: number): number { const { last } = this; return at >= last - 0.02 ? this.pages - 1 : this.clamp(at); }
  /** The browser moves it, which no page can do as well. This only keeps count, and steps back when a finger or the wheel takes over. */
  private scrolls(listen: <K extends keyof WindowEventMap>(el: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void, passive: boolean) => void): void {
    const { box, way } = this, halt = () => { const { moving } = this; cancelAnimationFrame(this.watch); this.watch = 0; if (!moving) return; this.stop(); this.speed = 0; this.scrolled(true); };
    listen(box, 'scroll', () => { if (!this.frame) this.scrolled(true); this.grow(); }, true);
    listen(box, 'touchstart', (e) => { halt(); this.follow(e); }, true);
    listen(box, 'wheel', (e) => { halt(); if (way === 'x' && Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.ctrlKey) box.scrollLeft += e.deltaY * (e.deltaMode ? 30 : 1); }, true);
    if (this.how.fresh && way === 'y') this.pullable(listen);
  }
  /**
   * A list that is thrown goes on by itself. Browsers see to that, but not in every app that shows pages, and some stop when the list grows
   * meanwhile. Where it stands still though it was quick, this goes on with the same speed.
   */
  private follow(e: TouchEvent): void {
    cancelAnimationFrame(this.watch);
    let was = this.scroll, at = was, then = 0, v = 0, idle = 0;
    this.touched = true;
    const el = e.target!, up = (u: Event) => { if ((u as TouchEvent).targetTouches.length) return; this.touched = false; for (const t of ['touchend', 'touchcancel']) el.removeEventListener(t, up); if (u.type === 'touchcancel' && !this.coasts) { cancelAnimationFrame(this.watch); this.watch = 0; } };
    for (const t of ['touchend', 'touchcancel']) el.addEventListener(t, up, { passive: true });
    const look = (now: number): void => {
      const dt = then ? Math.min(0.05, Math.max(0.001, (now - then) / 1000)) : 1 / 60, is = this.scroll, by = is - was, most = this.last * this.wide, ends = (v < 0 && is <= 0.5) || (v > 0 && is >= most - 1);
      then = now;
      was = is;
      if (this.coasts) {
        if (this.over || (ends && Math.abs(v) > FLUNG && !this.calm && !this.loading)) {
          // A spring that does not swing, as on an iPhone.
          const c = v + BOUNCE * this.over, k = Math.exp(-BOUNCE * dt), px = (this.over + c * dt) * k;
          v = (v - BOUNCE * c * dt) * k;
          if (Math.abs(px) < 0.5 && Math.abs(v) < 15) { this.stop(); this.scrolled(true); return; }
          this.beyond(px || 0.01);
          this.watch = requestAnimationFrame(look);
          return;
        }
        if (ends || Math.abs(v) < 15) { this.stop(); this.scrolled(true); return; }
        // By others, such as a program that leads elsewhere.
        if (Math.abs(is - at) > 2) at = is;
        at = clamp(at + v * COAST * (1 - Math.exp(-dt / COAST)), 0, most);
        v *= Math.exp(-dt / COAST);
        if (this.way === 'x') this.box.scrollLeft = at; else this.box.scrollTop = at;
        was = at;
      } else {
        // While a finger rests, its speed is forgotten. Afterwards what counts is how fast it was before it stood still.
        idle = by || this.touched ? 0 : idle + 1;
        if (!idle) v += (by / dt - v) * (1 - Math.exp(-dt / 0.04));
        if (idle > 2) {
          if (Math.abs(v) < FLUNG || ends) { this.watch = 0; return; }
          this.coasts = true;
          at = is;
        }
      }
      this.watch = requestAnimationFrame(look);
    };
    this.watch = requestAnimationFrame(look);
  }
  private scrolled(hand: boolean): void {
    this.measure();
    this.where = this.goal = this.scroll / this.wide;
    const to = this.near(this.where);
    if (to === this.to) return;
    this.to = to;
    this.how.turn?.(to, hand);
  }
  private grow(): void {
    const { box, how } = this;
    if (!this.list || !how.more || this.asking || this.whole || !this.able) return;
    const all = () => (this.way === 'x' ? box.scrollWidth : box.scrollHeight), was = all();
    if (was - this.scroll - this.view > this.view) return;
    this.asking = true;
    void (async () => {
      try { if ((await how.more!()) === false) this.whole = true; } finally { this.asking = false; }
      // One that is still short asks again, but only if something came.
      if (all() !== was) this.grow();
    })();
  }
  private pulls(px: number, slide = false): void {
    const { box } = this;
    box.style.transition = slide && !this.calm ? 'translate .25s ease-out' : '';
    box.style.translate = px ? `0 ${px}px` : '';
    this.how.pull?.(Math.min(1, px / PULLED));
  }
  private pullable(listen: (el: EventTarget, type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', fn: (e: TouchEvent) => void, passive: boolean) => void): void {
    let from: Touch | null = null, px = 0, pulling = false;
    listen(this.box, 'touchstart', (e) => { from = e.touches.length === 1 && this.scroll <= 0 && !this.loading && this.able ? e.touches[0]! : null; }, true);
    listen(this.box, 'touchmove', (e) => {
      const t = e.touches[0]!;
      if (!from) return;
      const x = t.clientX - from.clientX, y = t.clientY - from.clientY;
      if (!pulling) {
        if (!x && !y) return;
        // Whatever begins otherwise is the browser's, and so is what it has begun.
        if (y <= Math.abs(x) || !e.cancelable) { from = null; return; }
        pulling = true;
      }
      if (e.cancelable) e.preventDefault();
      px = y > 0 ? (y * 150) / (150 + y) : 0;
      this.pulls(px);
    }, false);
    const up = (e: TouchEvent, go: boolean) => {
      if (pulling) { if (e.cancelable && px > 4) e.preventDefault(); if (go && px >= PULLED) void this.fresh(); else this.pulls(0, true); }
      from = null; pulling = false; px = 0;
    };
    listen(this.box, 'touchend', (e) => up(e, true), false);
    listen(this.box, 'touchcancel', (e) => up(e, false), true);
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
