import { Gestures } from './gestures';

/**
 * Cards, tiles or things of a bag that one takes and puts somewhere else. They follow the finger or the mouse. With a keyboard, a gamepad or a `Menu`, and for
 * who cannot drag, pressing one picks it and pressing a place puts it there; Escape or the same one again puts it back. So make both out of buttons.
 *
 * What is under way has `data-held`, and the place that it would go to `data-over`, for your styles.
 */
export class Drag {
  /** What is held now, by dragging or after a press. */
  get item(): HTMLElement | null { return this.what; }

  private what: HTMLElement | null = null;
  private over: HTMLElement | null = null;
  private dragging = false;
  private x = 0;
  private y = 0;
  private cx = 0;
  private cy = 0;
  private hand: Gestures;
  private offs: (() => void)[] = [];

  /**
   * `items` and `into` are selectors for what can be taken and where it can go. `drop` runs when one is put into a place, and moves it there; what it did not move goes back by itself.
   * `can` says whether it may go there, `take` runs when one is taken, and `back` when it is put back. With `scroll` the box still scrolls that way, and one is taken by holding it.
   */
  constructor(private box: HTMLElement, private how: {
    items: string; into: string; drop: (item: HTMLElement, into: HTMLElement) => void; can?: (item: HTMLElement, into: HTMLElement) => boolean;
    take?: (item: HTMLElement) => void; back?: (item: HTMLElement) => void; on?: () => boolean; scroll?: 'x' | 'y'; still?: () => boolean;
  }) {
    let at: Element;
    const take = () => { const e = this.near(at, how.items); if (!e) return; if (this.what) this.put(null); this.dragging = true; this.x = this.y = 0; e.style.zIndex = '99'; e.style.pointerEvents = 'none'; this.holds(e); };
    this.hand = new Gestures(box, {
      scroll: how.scroll, wheel: false,
      on: (e) => { at = e; return (!how.on || how.on()) && !!this.near(e, how.items); },
      hold: how.scroll ? take : undefined,
      move: (g) => {
        if (!this.dragging) take();
        const e = this.what;
        if (!e || !this.dragging || g.fingers > 1) return;
        this.x += g.dx; this.y += g.dy;
        e.style.translate = `${this.x}px ${this.y}px`;
        const r = box.getBoundingClientRect();
        this.cx = g.x + r.left; this.cy = g.y + r.top;
        this.aim(this.under());
      },
      end: () => this.put(this.over),
    });
    const on = <K extends keyof WindowEventMap>(el: EventTarget, type: K, fn: (e: WindowEventMap[K]) => void) => { el.addEventListener(type, fn as any); this.offs.push(() => el.removeEventListener(type, fn as any)); };
    on(box, 'click', (e) => this.press(e.target as Element));
    // Held for long and let go where it was.
    for (const type of ['touchend', 'pointerup'] as const) on(window, type, () => { if (this.dragging) setTimeout(() => { if (this.dragging && !this.hand.busy) this.put(null); }); });
    on(window, 'keydown', (e) => { if (e.code === 'Escape' && this.what && !this.dragging) { e.preventDefault(); this.put(null); } });
  }

  /** Puts back what is held. */
  clear(): void { this.hand.clear(); this.put(null); }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { this.clear(); this.hand.close(); for (const f of this.offs) f(); this.offs = []; }

  private near(e: Element | null, what: string): HTMLElement | null { const at = e?.closest<HTMLElement>(what); return at && this.box.contains(at) ? at : null; }
  /** Of places within places the innermost that takes it. */
  private place(e: Element | null): HTMLElement | null {
    for (let at = this.near(e, this.how.into); at; at = this.near(at.parentElement, this.how.into)) if (!this.what!.contains(at) && (!this.how.can || this.how.can(this.what!, at))) return at;
    return null;
  }
  private under(): HTMLElement | null { return this.place(document.elementFromPoint(this.cx, this.cy)); }
  private aim(to: HTMLElement | null): void { if (to === this.over) return; this.over?.removeAttribute('data-over'); this.over = to; to?.setAttribute('data-over', ''); }
  private holds(e: HTMLElement): void { this.what = e; e.setAttribute('data-held', ''); this.how.take?.(e); }
  private press(at: Element): void {
    if (this.dragging || (this.how.on && !this.how.on())) return;
    const e = this.near(at, this.how.items), { what } = this;
    if (what) {
      if (e === what) return this.put(null);
      // The place that it lies in already is no other.
      const to = this.place(at);
      if (to && !to.contains(what)) return this.put(to);
      this.put(null);
    }
    if (e) this.holds(e);
  }
  private put(to: HTMLElement | null): void {
    const e = this.what, was = e?.getBoundingClientRect();
    this.aim(null);
    this.dragging = false;
    if (!e || !was) return;
    this.what = null;
    e.removeAttribute('data-held');
    e.style.translate = e.style.pointerEvents = '';
    if (to) this.how.drop(e, to); else this.how.back?.(e);
    const is = e.getBoundingClientRect(), x = was.left - is.left, y = was.top - is.top;
    if (!e.isConnected || (!x && !y) || (this.how.still?.() ?? matchMedia('(prefers-reduced-motion: reduce)').matches)) { e.style.zIndex = ''; return; }
    // From where it was let go to where it lies now.
    e.style.zIndex = '99';
    e.animate({ translate: [`${x}px ${y}px`, '0 0'] }, { duration: 200, easing: 'cubic-bezier(.2,.75,.25,1)' }).onfinish = () => { if (this.what !== e) e.style.zIndex = ''; };
  }
}
