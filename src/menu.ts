import type { Pad } from './pad';
import { Nudges } from './nudges';
import { pagerOf } from './pager';
import { able, rowOf, slider, step, turn, usable, writes } from './steps';

/** Keys that lead from one button to the next. */
export const WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
const UPRIGHT: [number, number][] = [[0, -1], [0, 1]], SIDES: [number, number][] = [...UPRIGHT, [-1, 0], [1, 0]];
/**
 * Panels made of ordinary buttons and links, used with a gamepad. The cross or the left stick
 * moves the focus to the next one in that direction, one button clicks it, one goes back, and the
 * right stick scrolls. To the side, a slider, a list to choose from and a row with `data-row` go a step instead.
 *
 * A row is one place for the focus: of several of which one is chosen it is on that one, see `row` of `Choice`. A row with `tabindex="0"` has it itself,
 * around two buttons with `data-by="-1"` and `"1"`, such as for how loud it is. Nothing outside of the open panel is ever touched.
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
    const { pad } = this, root = this.now();
    if (!root || !pad.active) return;
    const now = this.focused(root);
    // The first press only shows where one is.
    if (!now) { this.focus(this.start(root)); this.nudges.clear(); return; }
    if (pad.pressed(pad.no)) return this.back();
    if (pad.pressed(pad.yes)) return now.click();
    if (pad.right.y) this.scroller(now, root).scrollBy(0, pad.right.y * 900 * dt);
    const way = this.nudges.read(dt);
    // A gamepad has nothing else for a slider or a list.
    if (way && !(way[0] && (turn(now, way[0]) || this.along(now, way[0])))) this.focus(this.next(root, now, way));
  }

  /** Moves the focus without a gamepad, such as with arrow keys: [1, 0] is to the right. Where nothing has it yet, it goes to the first one. False when there is nothing that way. */
  move(way: [number, number]): boolean {
    const root = this.now(), at = root && this.focused(root), to = !root ? undefined : at && way[0] && this.along(at, way[0]) ? at : at ? this.next(root, at, way) : this.start(root);
    if (to !== at) this.focus(to);
    return !!to;
  }
  /** A key that was pressed, if it is an arrow or one of WASD and the panel is open. True when it was used. A `Shell` does this, and so do `Shortcuts` that have this menu. */
  key(e: KeyboardEvent): boolean {
    const way = WAYS[e.code || e.key], el = e.composedPath()[0] as Element;
    return !!way && !e.defaultPrevented && !writes(el) && !(way[0] && slider(el)) && !!this.open() && this.move(way);
  }
  private along(at: HTMLElement, by: number): boolean { const row = rowOf(at); return !!row && !!this.root?.contains(row) && step(row, by, false); }
  /** Where the focus begins in a panel. */
  first(root: HTMLElement): HTMLElement | undefined { const all = this.list(root); return all.find((e) => 'first' in e.dataset) ?? all[0]; }

  /** How many times one has to press to bring the focus from where it begins to each place in the panel, with the arrow keys or with a gamepad. What is not in there cannot be reached. Nothing is moved for that. */
  steps(root: HTMLElement, on: 'keys' | 'pad'): Map<HTMLElement, number> {
    const all = able(root), begin = this.first(root), seen = new Map<HTMLElement, number>();
    if (begin) seen.set(begin, 0);
    for (const [at, n] of seen) {
      // What is written in keeps the arrows, and what goes by steps those to the side.
      if (on === 'keys' && writes(at)) continue;
      for (const way of slider(at) || at instanceof HTMLSelectElement || rowOf(at) ? UPRIGHT : SIDES) {
        const pager = pagerOf(at, way[0] ? 'x' : 'y'), mine = (e: HTMLElement) => !!pager && pager.box.contains(e);
        const to = ahead(pager ? all.filter(mine) : all, at, way) ?? (pager && ahead(all.filter((e) => !mine(e)), at, way));
        if (to && !seen.has(to)) seen.set(to, n + 1);
      }
    }
    return seen;
  }

  /** At the edge of a page of a `Pager` that is the same height on the next one. */
  private next(root: HTMLElement, at: HTMLElement, way: [number, number]): HTMLElement | undefined {
    const all = this.list(root), side = way[0] !== 0, pager = pagerOf(at, side ? 'x' : 'y');
    if (!pager || !root.contains(pager.box)) return ahead(all, at, way);
    const mine = (e: HTMLElement) => pager.box.contains(e), to = ahead(all.filter(mine), at, way);
    if (to || !pager.turn(way[0] || way[1], true)) return to ?? ahead(all.filter((e) => !mine(e)), at, way);
    const mid = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return side ? r.top + r.height / 2 : r.left + r.width / 2; }, near = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return side ? r.left * way[0] : r.top * way[1]; };
    const row = mid(at);
    // To the side the same height comes first, up and down the row that is closest.
    return this.list(root).filter(mine).sort((a, b) => (side ? Math.abs(mid(a) - row) - Math.abs(mid(b) - row) || near(a) - near(b) : near(a) - near(b) || Math.abs(mid(a) - row) - Math.abs(mid(b) - row)))[0];
  }
  private now(): HTMLElement | null {
    const root = this.open();
    if (root !== this.root) { this.root = root; this.last = null; this.nudges.clear(); }
    return root;
  }
  private list(root: HTMLElement): HTMLElement[] { return able(root); }
  private focused(root: HTMLElement): HTMLElement | null {
    const el = (root.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;
    if (!el || !root.contains(el) || !usable(el) || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    this.last = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    return el;
  }
  private start(root: HTMLElement): HTMLElement | undefined {
    // Of a list only what it shows, or it would jump back.
    const { last } = this, all = this.list(root), there = all.filter((e) => { const p = pagerOf(e); return !p?.list || p.shows(e); }), some = there.length ? there : all;
    if (!last) return some.find((e) => 'first' in e.dataset) ?? some[0];
    const far = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - last.x, r.top + r.height / 2 - last.y); };
    return some.sort((a, b) => far(a) - far(b))[0];
  }
  private focus(el: HTMLElement | undefined): void {
    if (!el) return;
    el.focus({ preventScroll: true });
    const pager = pagerOf(el);
    if (pager?.list) return pager.see(el);
    // A page that is still coming must not be pulled in.
    if (!pager?.moving) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
  const place = (e: HTMLElement) => (rowOf(e) ?? e).getBoundingClientRect(), a = place(from);
  let best: HTMLElement | undefined, least = Infinity;
  for (const el of all) {
    if (el === from || el.contains(from) || from.contains(el)) continue;
    const b = place(el);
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
