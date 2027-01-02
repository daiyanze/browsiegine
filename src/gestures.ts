import { hyp } from './math';
import { FIELD } from './typing';

/** Pixels that a finger may shake in a tap or while it is held. */
const SHAKE = 10;
/** Milliseconds until a finger that lies still is held, and in which a second tap makes a double one. */
const HOLD = 450;
const AGAIN = 300;
/** Pixels that the second tap may be off. */
const NEAR = 40;

/** What the fingers did since the last time. */
export interface Grip {
  /** The middle between the fingers, in pixels from the corner of the element. */
  x: number; y: number;
  /** How far that has gone. */
  dx: number; dy: number;
  /** How much further apart they are, 2 for twice as far, and how far they turned, in radians clockwise. 1 and 0 for a single finger. */
  scale: number; turn: number;
  /** How many fingers. */
  fingers: number;
}
interface How {
  on?: (at: Element) => boolean;
  tap?: (x: number, y: number) => void;
  double?: (x: number, y: number) => void;
  hold?: (x: number, y: number) => void;
  move?: (g: Grip) => void;
  end?: (vx: number, vy: number) => void;
  scroll?: 'x' | 'y';
  wheel?: boolean;
}

/**
 * All that fingers do on an element: tap, tap twice, hold, drag, and with two of them spread, pinch and turn. Each touch is
 * only one of these, and a button under the finger is only pressed by a tap. A mouse does the same: it clicks, clicks twice, is held or uses its right button, drags, and
 * its wheel is the two fingers.
 *
 * For actions of a game give `touch` to `Controls` instead, for pages use `Pager`, for a map `Zoom`, and for cards `Drag`.
 */
export class Gestures {
  /** Whether something is being dragged, pinched or held now. */
  get busy(): boolean { return this.mine || this.held; }
  /** Whether a finger has been still for long enough, until it is let go. It may be dragged then. */
  get holding(): boolean { return this.held; }

  private fingers = new Map<number, { x: number; y: number }>();
  /** What the fingers were like when `move` last ran. */
  private was = { x: 0, y: 0, far: 0, angle: 0 };
  private from = { x: 0, y: 0, at: 0 };
  private mine = false;
  private held = false;
  private lost = false;
  /** More than one finger has been down since the first. */
  private many = false;
  private timer = 0;
  /** A tap that waits for the second one. */
  private first: { x: number; y: number; at: number; timer: number } | null = null;
  private second = false;
  private speed = { x: 0, y: 0, at: 0 };
  private deaf = -1;
  private offs: (() => void)[] = [];
  private follows: (() => void)[] = [];

  /**
   * All places are in pixels from the corner of the element. `tap` waits a moment where there is a `double`, and is left out when that comes. `hold` runs once, while the finger is still down.
   * `move` runs for every move of one finger or more, and `end` when the last one is gone, with its speed in pixels a second, 0 where it stood still or something broke it off.
   *
   * `on` gets the element under the first finger and says whether it counts. With `scroll` the page still scrolls that way, and dragging only begins after holding.
   * `wheel: false` leaves the wheel to the page; otherwise it gives `move` a `scale`.
   */
  constructor(private el: HTMLElement, private how: How) {
    const { style } = el, was = style.cssText, css = getComputedStyle(el);
    if (css.touchAction !== 'none') style.touchAction = how.scroll ? `pan-${how.scroll}` : how.move ? 'none' : how.double || how.hold ? 'manipulation' : css.touchAction;
    // A phone would mark words or show a menu of its own.
    if (how.hold || how.move) style.cssText += ';-webkit-user-select:none;user-select:none;-webkit-touch-callout:none';
    this.offs.push(() => { style.cssText = was; });
    const on = <E extends Event>(type: string, fn: (e: E) => void, capture = false) => { el.addEventListener(type, fn as any, { passive: false, capture }); this.offs.push(() => el.removeEventListener(type, fn as any, { capture })); };
    on<TouchEvent>('touchstart', (e) => this.touched(e));
    on<PointerEvent>('pointerdown', (e) => this.clicked(e));
    on<MouseEvent>('click', (e) => { if (!e.isTrusted || !e.detail || e.timeStamp > this.deaf) return; this.deaf = -1; e.preventDefault(); e.stopPropagation(); }, true);
    if (how.hold) on<Event>('contextmenu', (e) => e.preventDefault());
    // What is dragged must not be the picture itself.
    if (how.move) on<Event>('dragstart', (e) => e.preventDefault());
    if (how.move && how.wheel !== false) on<WheelEvent>('wheel', (e) => {
      if (this.how.on && !this.how.on(e.target as Element)) return;
      e.preventDefault();
      // Two fingers on a touchpad arrive as a wheel with Ctrl, in small steps.
      const by = e.deltaY * (e.deltaMode ? 30 : 1), [x, y] = this.at(e.clientX, e.clientY);
      if (by) this.how.move!({ x, y, dx: 0, dy: 0, scale: Math.exp(-Math.max(-150, Math.min(150, by)) * (e.ctrlKey ? 0.01 : 0.002)), turn: 0, fingers: 2 });
    });
  }

  /** Forgets what is down. `end` runs if something was being moved. */
  clear(): void { if (this.fingers.size) this.over(true, 0); if (this.first) clearTimeout(this.first.timer); this.first = null; }
  close(): void { this.clear(); for (const f of this.offs) f(); this.offs = []; }

  private at(x: number, y: number): [number, number] { const r = this.el.getBoundingClientRect(); return [x - r.left, y - r.top]; }
  private follow(el: EventTarget, type: string, fn: (e: any) => void): void { el.addEventListener(type, fn, { passive: false }); this.follows.push(() => el.removeEventListener(type, fn)); }

  // ---- fingers ----
  private touched(e: TouchEvent): void {
    // A finger whose end never arrived must not hold anything for ever.
    const there = new Set(Array.from(e.touches, (t) => t.identifier));
    if (this.fingers.size && ![...this.fingers.keys()].some((id) => there.has(id))) this.over(true, 0);
    for (const t of Array.from(e.changedTouches)) {
      if (!this.fingers.size) { if (!this.begin(t.identifier, t.clientX, t.clientY, e)) return; } else if (!this.add(t)) continue;
      // They go to where the finger came down, also when that has left the page meanwhile.
      const el = e.target!;
      this.follow(el, 'touchmove', (m: TouchEvent) => this.slid(m, el));
      this.follow(el, 'touchend', (m: TouchEvent) => this.up(m, el, false));
      this.follow(el, 'touchcancel', (m: TouchEvent) => this.up(m, el, true));
    }
  }
  private add(t: Touch): boolean {
    // Two fingers are no tap and no longer held still. Where nothing can be moved they are nothing.
    clearTimeout(this.timer);
    this.many = true;
    if (!this.how.move || this.how.scroll || this.lost || this.held) { if (!this.held && !this.mine) this.lost = true; return false; }
    this.flush();
    this.fingers.set(t.identifier, { x: t.clientX, y: t.clientY });
    this.mine = true;
    this.base();
    return true;
  }
  private slid(e: TouchEvent, el: EventTarget): void {
    let any = false;
    for (const t of Array.from(e.changedTouches)) { const f = t.target === el ? this.fingers.get(t.identifier) : undefined; if (f) { f.x = t.clientX; f.y = t.clientY; any = true; } }
    if (!any) return;
    this.moved(e.timeStamp);
    if (this.busy && e.cancelable) e.preventDefault();
  }
  private up(e: TouchEvent, el: EventTarget, broken: boolean): void {
    for (const t of Array.from(e.changedTouches)) {
      const f = t.target === el ? this.fingers.get(t.identifier) : undefined;
      if (!f) continue;
      // A busy phone tells only here how far it really went.
      if (!broken && (f.x !== t.clientX || f.y !== t.clientY)) { f.x = t.clientX; f.y = t.clientY; this.moved(e.timeStamp); }
      if ((this.busy || this.lost || this.second) && e.cancelable) e.preventDefault();
      if (this.fingers.size > 1) { this.fingers.delete(t.identifier); this.base(); } else this.over(broken, e.timeStamp);
    }
  }

  // ---- a mouse ----
  private clicked(e: PointerEvent): void {
    if (e.pointerType !== 'mouse' || this.fingers.size || e.button === 1 || (e.button === 2 && !this.how.hold)) return;
    if (!this.begin(-1, e.clientX, e.clientY, e)) return;
    this.follow(window, 'pointermove', (m: PointerEvent) => { const f = this.fingers.get(-1); if (!f || m.pointerType !== 'mouse') return; f.x = m.clientX; f.y = m.clientY; this.moved(m.timeStamp); });
    this.follow(window, 'pointerup', (m: PointerEvent) => { if (m.pointerType === 'mouse') this.over(false, m.timeStamp); });
    this.follow(window, 'blur', () => this.over(true, 0));
    if (e.button === 2) { clearTimeout(this.timer); this.hold(); }
  }

  // ---- what it means ----
  private begin(id: number, x: number, y: number, e: Event): boolean {
    this.deaf = -1;
    const target = e.target as Element;
    if ((this.how.on && !this.how.on(target)) || target.closest(FIELD)) return false;
    this.fingers.set(id, { x, y });
    this.from = { x, y, at: e.timeStamp };
    this.mine = this.held = this.lost = this.many = false;
    this.base();
    const { first } = this;
    this.second = false;
    if (first) {
      if (hyp(x - first.x, y - first.y) < NEAR) { clearTimeout(first.timer); this.second = true; } else this.flush();
    }
    if (this.how.hold) this.timer = window.setTimeout(() => this.hold(), HOLD);
    return true;
  }
  /** From here on `move` counts. */
  private base(): void {
    this.was = this.look();
    this.speed = { x: 0, y: 0, at: this.speed.at };
  }
  private look(): { x: number; y: number; far: number; angle: number } {
    const all = [...this.fingers.values()], a = all[0]!, b = all[1];
    if (!b) return { x: a.x, y: a.y, far: 0, angle: 0 };
    let x = 0, y = 0;
    for (const f of all) { x += f.x / all.length; y += f.y / all.length; }
    return { x, y, far: hyp(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }
  private moved(now: number): void {
    const { how, was } = this;
    if (this.lost) return;
    const is = this.look();
    if (!this.mine) {
      if (hyp(is.x - this.from.x, is.y - this.from.y) < SHAKE) return;
      clearTimeout(this.timer);
      if (!this.held) this.flush();
      if (!how.move || (how.scroll && !this.held && this.fingers.has(-1) === false)) { if (!this.held) this.lost = true; return; }
      this.mine = true;
    }
    const dx = is.x - was.x, dy = is.y - was.y, dt = (now - (this.speed.at || this.from.at)) / 1000, [x, y] = this.at(is.x, is.y);
    if (dt > 0) {
      const k = 1 - Math.exp(-dt / 0.025);
      this.speed = { x: this.speed.x + (dx / dt - this.speed.x) * k, y: this.speed.y + (dy / dt - this.speed.y) * k, at: now };
    }
    let turn = is.angle - was.angle;
    if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
    this.was = is;
    how.move!({ x, y, dx, dy, scale: was.far > 1 && is.far > 1 ? is.far / was.far : 1, turn, fingers: this.fingers.size });
  }
  private hold(): void {
    if (this.mine || this.lost || !this.fingers.size) return;
    this.flush();
    this.held = true;
    this.how.hold?.(...this.at(this.from.x, this.from.y));
  }
  /** The tap that waited for a second one which does not come. */
  private flush(): void {
    const { first } = this;
    this.first = null;
    this.second = false;
    if (first) { clearTimeout(first.timer); this.how.tap?.(...this.at(first.x, first.y)); }
  }
  private over(broken: boolean, now: number): void {
    const { mine, held, lost, second, how, from, speed } = this;
    clearTimeout(this.timer);
    for (const f of this.follows) f();
    this.follows = [];
    this.fingers.clear();
    this.mine = this.held = this.lost = this.second = false;
    this.speed = { x: 0, y: 0, at: 0 };
    if (mine || held || lost) this.deaf = broken ? Infinity : now + 400;
    if (mine) { const thrown = !broken && now - speed.at < 80; how.end?.(thrown ? speed.x : 0, thrown ? speed.y : 0); }
    if (mine || held || lost || broken || this.many) return;
    if (second) { this.first = null; how.double!(...this.at(from.x, from.y)); return; }
    if (!how.double) { how.tap?.(...this.at(from.x, from.y)); return; }
    this.first = { x: from.x, y: from.y, at: now, timer: window.setTimeout(() => this.flush(), AGAIN) };
  }
}
