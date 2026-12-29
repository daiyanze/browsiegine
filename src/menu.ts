import type { Pad } from './pad';

const ABLE = 'button, a[href], summary, input, select, textarea, [tabindex="0"]';
/** Seconds until a direction that is held repeats, and between the times after that. */
const FIRST = 0.38;
const NEXT = 0.11;

type Way = [x: number, y: number];

/**
 * Panels made of ordinary buttons and links, used with a gamepad. The cross or the left stick
 * moves the focus to the next one in that direction, one button clicks it, one goes back, and the
 * right stick scrolls. Nothing outside of the open panel is ever touched.
 *
 * Show where the focus is: browsers do not always outline it when it was moved by a program.
 */
export class Menu {
  private held: Way | null = null;
  private wait = 0;
  private root: HTMLElement | null = null;
  /** Where the focus was, for panels that make their buttons anew. */
  private last: { x: number; y: number } | null = null;

  /**
   * `open` gives the panel that is open now, or null. In a new panel the focus goes to where the
   * game has put it, else to the element with `data-first`, else to the first one. `back` runs for the button that goes back.
   */
  constructor(private pad: Pad<any>, private open: () => HTMLElement | null, private back: () => void = () => {}) {}

  /** Call for every picture, after `pad.read()`, with the seconds since the last one. */
  read(dt: number): void {
    const { pad } = this, root = this.open();
    if (root !== this.root) { this.root = root; this.last = null; this.held = this.way(); this.wait = FIRST; }
    if (!root || !pad.active) return;
    const now = this.focused(root);
    // The first press only shows where one is.
    if (!now) { this.enter(root); this.held = this.way(); this.wait = FIRST; return; }
    if (pad.pressed(pad.no)) return this.back();
    if (pad.pressed(pad.yes)) return now.click();
    if (pad.right.y) this.scroller(now, root).scrollBy(0, pad.right.y * 900 * dt);
    const way = this.way();
    if (!way) { this.held = null; return; }
    if (this.held && this.held[0] === way[0] && this.held[1] === way[1]) { if ((this.wait -= dt) > 0) return; this.wait = NEXT; } else this.wait = FIRST;
    this.held = way;
    this.focus(this.next(root, now, way));
  }

  private way(): Way | null {
    const { pad } = this, { x, y } = pad.left;
    for (const [b, w] of [['up', [0, -1]], ['down', [0, 1]], ['left', [-1, 0]], ['right', [1, 0]]] as ['up', Way][]) if (pad.pull(b) > 0.5) return w;
    if (Math.max(Math.abs(x), Math.abs(y)) < 0.5) return null;
    return Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
  }
  private list(root: HTMLElement): HTMLElement[] {
    return Array.from(root.querySelectorAll<HTMLElement>(ABLE)).filter((el) => !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
  }
  private focused(root: HTMLElement): HTMLElement | null {
    const el = (root.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;
    if (!el || !root.contains(el) || !el.matches(ABLE) || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    this.last = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    return el;
  }
  private enter(root: HTMLElement): void {
    const all = this.list(root), { last } = this;
    const far = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - last!.x, r.top + r.height / 2 - last!.y); };
    const el = last ? all.sort((a, b) => far(a) - far(b))[0] : all.find((e) => 'first' in e.dataset) ?? all[0];
    this.focus(el);
  }
  private focus(el: HTMLElement | undefined): void {
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** The nearest in that direction. What lies straight ahead comes before what is closer but off to the side. */
  private next(root: HTMLElement, from: HTMLElement, [x, y]: Way): HTMLElement | undefined {
    const a = from.getBoundingClientRect();
    let best: HTMLElement | undefined, least = Infinity;
    for (const el of this.list(root)) {
      if (el === from || el.contains(from) || from.contains(el)) continue;
      const b = el.getBoundingClientRect();
      const mid = [b.left + b.width / 2 - a.left - a.width / 2, b.top + b.height / 2 - a.top - a.height / 2];
      const gapX = Math.max(0, b.left - a.right, a.left - b.right), gapY = Math.max(0, b.top - a.bottom, a.top - b.bottom);
      const [on, ahead, side, off] = x ? [mid[0] * x, gapX, gapY, Math.abs(mid[1])] : [mid[1] * y, gapY, gapX, Math.abs(mid[0])];
      // Beside each other in the wrong direction: not ahead at all.
      if (on < 2 || (!ahead && side > 0)) continue;
      const far = ahead + side * 3 + off * 0.15 + on * 0.05;
      if (far < least) { least = far; best = el; }
    }
    return best;
  }
  private scroller(from: HTMLElement, root: HTMLElement): HTMLElement {
    for (let el: HTMLElement | null = from; el && el !== root; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    return root;
  }
}
