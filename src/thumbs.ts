/**
 * Playing with two thumbs: the left one steers from wherever it lands, the right one has buttons.
 * It reads touch events and not pointer events, because phones agree on these.
 *
 * A right thumb that lands beside the buttons, or on one with `data-look`, can look around with
 * `turned` or serve as a second stick with `aimed`. `landed` and `poked` tell of a short touch there.
 * Games that ask for none of these notice nothing.
 */
export class Thumbs<B extends string> {
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private right: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private last = { x: 0, y: 0 };
  /** How far the right thumb has gone, and since when it is down. */
  private far = 0;
  private since = 0;
  private came = false;
  private poke = false;
  private moved = { x: 0, y: 0 };
  private on = new Map<number, B>();
  private tapped = new Set<B>();
  private buttons: [B, HTMLElement][];
  private knob: HTMLElement;

  /**
   * `pad` takes the touches and holds the buttons, each with its name in `data-b`. `base` is the
   * stick, with its knob inside. `wake` runs in a touch, the only place where a phone lets sound begin.
   * `reach` is how far the knob goes, `side` how much of the width, from the left, belongs to the stick.
   */
  constructor(private pad: HTMLElement, private base: HTMLElement, wake: () => void, readonly reach = 46, public side = 0.55) {
    this.knob = base.firstElementChild as HTMLElement;
    this.buttons = ([...pad.querySelectorAll('[data-b]')] as HTMLElement[]).map((el) => [el.dataset.b as B, el]);
    const listen = (type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', fn: (e: TouchEvent) => void) =>
      pad.addEventListener(type, (e) => { if (e.cancelable) e.preventDefault(); fn(e); this.show(); }, { passive: false });
    listen('touchstart', (e) => {
      wake();
      // A finger whose end never arrived must not hold anything for ever.
      const there = new Set(Array.from(e.touches, (t) => t.identifier));
      if (this.stick && !there.has(this.stick.id)) this.stick = null;
      if (this.right && !there.has(this.right.id)) this.right = null;
      for (const id of [...this.on.keys()]) if (!there.has(id)) this.on.delete(id);
      for (const t of Array.from(e.changedTouches)) {
        const b = this.under(t.clientX, t.clientY, 1.25);
        if (b) this.press(t.identifier, b);
        if (!b && !this.stick && t.clientX < innerWidth * this.side) this.stick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 };
        // Whoever fires with the one finger and looks with another goes on looking with the later one.
        else if (!b || this.looks(b)) { this.far = 0; this.since = e.timeStamp; this.came = true; this.right = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; this.last = { x: t.clientX, y: t.clientY }; }
      }
    });
    listen('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (this.right?.id === t.identifier) {
          this.moved.x += t.clientX - this.last.x;
          this.moved.y += t.clientY - this.last.y;
          this.far += Math.hypot(t.clientX - this.last.x, t.clientY - this.last.y);
          this.last = { x: t.clientX, y: t.clientY };
          this.pull(this.right, t.clientX, t.clientY);
        } else if (this.stick?.id === t.identifier) this.pull(this.stick, t.clientX, t.clientY);
        else if (this.on.has(t.identifier) && !this.looks(this.on.get(t.identifier)!)) {
          // A thumb may slide from one button to the next.
          const b = this.under(t.clientX, t.clientY, 1);
          if (b && b !== this.on.get(t.identifier)) this.press(t.identifier, b);
        }
      }
    });
    for (const type of ['touchend', 'touchcancel'] as const) listen(type, (e) => {
      for (const t of Array.from(e.changedTouches)) { if (this.stick?.id === t.identifier) this.stick = null; if (this.right?.id === t.identifier) { this.right = null; if (this.far < 12 && e.timeStamp - this.since < 280) this.poke = true; } this.on.delete(t.identifier); }
    });
  }
  private looks(b: B): boolean { return this.buttons.some(([n, el]) => n === b && 'look' in el.dataset); }
  private press(id: number, b: B): void { this.on.set(id, b); this.tapped.add(b); }
  private pull(s: { x: number; y: number; dx: number; dy: number }, x: number, y: number): void {
    s.dx = x - s.x;
    s.dy = y - s.y;
    // The middle comes along, so that turning round never takes a long way back.
    const d = Math.hypot(s.dx, s.dy);
    if (d > this.reach) { const k = 1 - this.reach / d; s.x += s.dx * k; s.y += s.dy * k; s.dx = x - s.x; s.dy = y - s.y; }
  }
  /** The button nearest to a finger, if it is within `k` times its size. */
  private under(x: number, y: number, k: number): B | null {
    let best: B | null = null;
    let least = 1;
    for (const [b, el] of this.buttons) {
      const r = el.getBoundingClientRect();
      const d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) / ((r.width / 2) * k);
      if (d < least) { least = d; best = b; }
    }
    return best;
  }
  private show(): void {
    const s = this.stick;
    const r = this.pad.getBoundingClientRect();
    this.base.classList.toggle('on', !!s);
    this.base.style.transform = s ? `translate(${s.x - r.left - this.base.offsetLeft - this.base.offsetWidth / 2}px,${s.y - r.top - this.base.offsetTop - this.base.offsetHeight / 2}px)` : '';
    this.knob.style.transform = s ? `translate(${s.dx}px,${s.dy}px)` : '';
    const now = new Set(this.on.values());
    for (const [b, el] of this.buttons) el.classList.toggle('on', now.has(b));
  }

  /** How far the stick is from its middle, in CSS pixels, at most `reach`. */
  get pulled(): { dx: number; dy: number } | null { return this.stick; }
  /** The same for a right thumb that is not on a plain button. */
  get aimed(): { dx: number; dy: number } | null { return this.right; }
  /** How far that thumb went since the last time, in CSS pixels, to turn the view by. */
  turned(): [dx: number, dy: number] { const { x, y } = this.moved; this.moved = { x: 0, y: 0 }; return [x, y]; }
  /** Whether it came down since the last time. */
  landed(): boolean { const c = this.came; this.came = false; return c; }
  /** Whether it went up again at once and without looking around. */
  poked(): boolean { const p = this.poke; this.poke = false; return p; }
  /** The buttons that are down, or were since the last time. Call once a step. */
  take(): Set<B> {
    const now = new Set<B>([...this.on.values(), ...this.tapped]);
    this.tapped.clear();
    return now;
  }
  clear(): void { this.stick = this.right = null; this.came = this.poke = false; this.moved = { x: 0, y: 0 }; this.on.clear(); this.tapped.clear(); this.show(); }
}
