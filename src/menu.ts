import type { Pad } from './pad';
import { Nudges } from './nudges';

const ABLE = 'button, a[href], summary, input, select, textarea, [tabindex="0"]';
/**
 * Panels made of ordinary buttons and links, used with a gamepad. The cross or the left stick
 * moves the focus to the next one in that direction, one button clicks it, one goes back, and the
 * right stick scrolls. Nothing outside of the open panel is ever touched.
 *
 * Show where the focus is: browsers do not always outline it when it was moved by a program.
 */
export class Menu {
  private nudges: Nudges;
  private root: HTMLElement | null = null;
  /** Where the focus was, for panels that make their buttons anew. */
  private last: { x: number; y: number } | null = null;

  /**
   * `open` gives the panel that is open now, or null. In a new panel the focus goes to where the
   * game has put it, else to the element with `data-first`, else to the first one. `back` runs for the button that goes back.
   */
  constructor(private pad: Pad<any>, private open: () => HTMLElement | null, private back: () => void = () => {}) { this.nudges = new Nudges(pad); }

  /** Call for every picture, after `pad.read()`, with the seconds since the last one. */
  read(dt: number): void {
    const { pad } = this, root = this.open();
    if (root !== this.root) { this.root = root; this.last = null; this.nudges.clear(); }
    if (!root || !pad.active) return;
    const now = this.focused(root);
    // The first press only shows where one is.
    if (!now) { this.enter(root); this.nudges.clear(); return; }
    if (pad.pressed(pad.no)) return this.back();
    if (pad.pressed(pad.yes)) return now.click();
    if (pad.right.y) this.scroller(now, root).scrollBy(0, pad.right.y * 900 * dt);
    const way = this.nudges.read(dt);
    if (way) this.focus(ahead(this.list(root), now, way));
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
  private scroller(from: HTMLElement, root: HTMLElement): HTMLElement {
    for (let el: HTMLElement | null = from; el && el !== root; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    return root;
  }
}

/**
 * The nearest of them from one place in that direction, for screens that are not made of buttons.
 * What lies straight ahead comes before what is closer but off to the side.
 */
export function ahead(all: HTMLElement[], from: HTMLElement, [x, y]: [number, number]): HTMLElement | undefined {
  const a = from.getBoundingClientRect();
  let best: HTMLElement | undefined, least = Infinity;
  for (const el of all) {
    if (el === from || el.contains(from) || from.contains(el)) continue;
    const b = el.getBoundingClientRect();
    const mid = [b.left + b.width / 2 - a.left - a.width / 2, b.top + b.height / 2 - a.top - a.height / 2];
    const gapX = Math.max(0, b.left - a.right, a.left - b.right), gapY = Math.max(0, b.top - a.bottom, a.top - b.bottom);
    const [on, far, side, off] = x ? [mid[0] * x, gapX, gapY, Math.abs(mid[1])] : [mid[1] * y, gapY, gapX, Math.abs(mid[0])];
    // Beside each other in the wrong direction: not ahead at all.
    if (on < 2 || (!far && side > 0)) continue;
    const cost = far + side * 3 + off * 0.15 + on * 0.05;
    if (cost < least) { least = cost; best = el; }
  }
  return best;
}
