// Everything a game does to the page's own elements lives here, so it can all be undone.
// Destruction is visual only and never triggers layout:
//   * elements are hidden with `visibility` (the box keeps its space),
//   * words are hidden with the CSS Custom Highlight API (no DOM change at all),
//   * hit reactions use the Web Animations API on transform/opacity.
import { PageBlock } from './block';

const MAX_RANGES = 6000;

export interface WordHit {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  font: string;
  color: string;
}

interface Journal {
  el: HTMLElement | SVGElement;
  value: string;
  priority: string;
  hadStyle: boolean;
}

declare class Highlight {
  constructor(...ranges: AbstractRange[]);
  add(r: AbstractRange): void;
  delete(r: AbstractRange): boolean;
  clear(): void;
  size: number;
}

export class PageFx {
  private journal: Journal[] = [];
  private dead: Highlight | null = null;
  private burn: Highlight | null = null;
  private order: AbstractRange[] = [];
  private taken = new WeakMap<Node, number[]>();
  private styles = new WeakMap<Element, { font: string; color: string }>();
  private styleEl: HTMLStyleElement | null = null;
  private hadClass = true;
  private pending = new Set<Animation>();
  private disposed = false;
  wordsHidden = 0;
  /** Everything done since `mark`, so that `rollback` can undo just that. */
  private since: { journal: number; anims: Set<Animation>; words: { sr: AbstractRange; node: Node; s: number; e: number }[] } | null = null;

  /**
   * `name` keeps two games on one page apart: it is part of every class, attribute and
   * highlight that is added. While the game runs, `<html>` has the class `<name>-on`, and
   * `css` holds the game's own rules for that time.
   */
  constructor(private name: string, private css = '') {}

  init(): void {
    const name = this.name;
    const css = (globalThis as any).CSS;
    if (css && css.highlights && typeof (globalThis as any).Highlight === 'function') {
      this.dead = new (globalThis as any).Highlight();
      this.burn = new (globalThis as any).Highlight();
      css.highlights.set(`${name}-dead`, this.dead);
      css.highlights.set(`${name}-burn`, this.burn);
    }
    const st = document.createElement('style');
    st.setAttribute(`data-${name}`, '');
    st.textContent =
      `::highlight(${name}-dead){color:transparent;text-decoration-color:transparent;text-shadow:none;}` +
      `::highlight(${name}-burn){color:rgba(60,40,30,.55);background-color:rgba(30,20,10,.12);}` +
      `html.${name}-on{scroll-behavior:auto !important;}` +
      // Frames would swallow the mouse, so nobody could aim at or over them.
      `html.${name}-on iframe,html.${name}-on embed,html.${name}-on object{pointer-events:none !important;}` +
      this.css;
    document.documentElement.appendChild(st);
    this.hadClass = document.documentElement.hasAttribute('class');
    document.documentElement.classList.add(`${name}-on`);
    this.styleEl = st;
  }

  /** Quick shake when a block is hit. */
  hit(b: PageBlock, dx: number, dy: number): void {
    const el = b.el as HTMLElement;
    if (!el.animate) return;
    try {
      el.animate(
        [{ transform: `translate(${dx * 3}px,${dy * 3}px)` }, { transform: `translate(${-dx * 2}px,${-dy * 2}px)` }, { transform: 'none' }],
        { duration: 130 },
      );
    } catch {
      /* some elements cannot be animated */
    }
  }

  /** Collapses the element, then hides it without changing the layout. */
  destroy(b: PageBlock): void {
    const el = b.el as HTMLElement;
    const hide = () => {
      if (!el.style || this.disposed) return;
      this.journal.push({
        el, value: el.style.getPropertyValue('visibility'), priority: el.style.getPropertyPriority('visibility'), hadStyle: el.hasAttribute('style'),
      });
      el.style.setProperty('visibility', 'hidden', 'important');
    };
    try {
      const rot = ((b.id * 37) % 9) - 4;
      const anim = el.animate(
        [
          { transform: 'none', opacity: 1, filter: 'none' },
          { transform: `translateY(6px) scale(.97) rotate(${rot * 0.4}deg)`, opacity: 0.85, filter: 'brightness(1.8)', offset: 0.25 },
          { transform: `translateY(14px) scale(.9) rotate(${rot}deg)`, opacity: 0, filter: 'brightness(.6)' },
        ],
        { duration: 340, easing: 'ease-in', fill: 'forwards' },
      );
      this.pending.add(anim);
      const since = this.since;
      since?.anims.add(anim);
      anim.onfinish = () => {
        this.pending.delete(anim);
        since?.anims.delete(anim);
        hide();
        anim.cancel();
      };
    } catch {
      hide();
    }
  }

  /**
   * Knocks out the word under a viewport point. Returns what was removed so the renderer
   * can throw it across the screen, or null when there is no fresh word there.
   */
  knockWord(vx: number, vy: number, burn = false): WordHit | null {
    if (!this.dead) return null;
    if (vx < 0 || vy < 0 || vx >= window.innerWidth || vy >= window.innerHeight) return null;
    const pos = (document as any).caretRangeFromPoint ? document.caretRangeFromPoint(vx, vy) : null;
    if (!pos) return null;
    const node = pos.startContainer;
    if (node.nodeType !== 3) return null;
    const text = (node as Text).data;
    let i = pos.startOffset;
    if (i >= text.length) i = text.length - 1;
    if (i < 0) return null;
    if (/\s/.test(text[i])) {
      if (i > 0 && !/\s/.test(text[i - 1])) i--;
      else return null;
    }
    let s = i;
    let e = i + 1;
    const cjk = text.charCodeAt(i) > 0x2e7f;
    if (cjk) {
      if (e < text.length && text.charCodeAt(e) > 0x2e7f) e++;
    } else {
      while (s > 0 && i - s < 14 && !/\s/.test(text[s - 1]) && text.charCodeAt(s - 1) <= 0x2e7f) s--;
      while (e < text.length && e - i < 14 && !/\s/.test(text[e]) && text.charCodeAt(e) <= 0x2e7f) e++;
    }
    let taken = this.taken.get(node);
    if (taken) {
      for (let k = 0; k < taken.length; k += 2) if (s < taken[k + 1] && e > taken[k]) return null;
    }
    const parent = node.parentElement;
    if (!parent) return null;
    const range = document.createRange();
    range.setStart(node, s);
    range.setEnd(node, e);
    const r = range.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    // The caret API snaps to the nearest text, so make sure the point really is on the word.
    if (vx < r.left - 6 || vx > r.right + 6 || vy < r.top - 4 || vy > r.bottom + 4) return null;
    if (!taken) this.taken.set(node, (taken = []));
    taken.push(s, e);
    const sr = new StaticRange({ startContainer: node, startOffset: s, endContainer: node, endOffset: e });
    (burn && Math.random() < 0.35 ? this.burn! : this.dead).add(sr);
    this.order.push(sr);
    this.since?.words.push({ sr, node, s, e });
    this.wordsHidden++;
    if (this.order.length > MAX_RANGES) {
      const old = this.order.shift()!;
      this.dead.delete(old);
      this.burn!.delete(old);
    }
    let st = this.styles.get(parent);
    if (!st) {
      const cs = getComputedStyle(parent);
      st = { font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, color: cs.color };
      this.styles.set(parent, st);
    }
    return { text: text.slice(s, e), x: r.left, y: r.top, w: r.width, h: r.height, font: st.font, color: st.color };
  }

  /** Starts a stretch of damage that can be taken back with `rollback`. */
  mark(): void {
    this.since = { journal: this.journal.length, anims: new Set(), words: [] };
  }

  /** Takes back the damage done since `mark` and starts a new stretch. */
  rollback(): void {
    const m = this.since;
    if (!m) return;
    for (const a of m.anims) {
      this.pending.delete(a);
      a.cancel();
    }
    this.undoJournal(m.journal);
    const gone = new Set<AbstractRange>();
    for (const w of m.words) {
      gone.add(w.sr);
      this.dead?.delete(w.sr);
      this.burn?.delete(w.sr);
      const taken = this.taken.get(w.node);
      if (!taken) continue;
      for (let k = 0; k < taken.length; k += 2) {
        if (taken[k] !== w.s || taken[k + 1] !== w.e) continue;
        taken.splice(k, 2);
        break;
      }
    }
    this.order = this.order.filter((r) => !gone.has(r));
    this.wordsHidden -= m.words.length;
    this.mark();
  }

  private undoJournal(from: number): void {
    for (let i = this.journal.length - 1; i >= from; i--) {
      const j = this.journal[i];
      if (j.value) j.el.style.setProperty('visibility', j.value, j.priority);
      else j.el.style.removeProperty('visibility');
      if (!j.hadStyle && !j.el.getAttribute('style')) j.el.removeAttribute('style');
    }
    this.journal.length = from;
  }

  /** Puts the page back exactly as it was. */
  restore(): void {
    this.disposed = true;
    for (const a of this.pending) a.cancel();
    this.pending.clear();
    this.undoJournal(0);
    const css = (globalThis as any).CSS;
    if (css && css.highlights) {
      css.highlights.delete(`${this.name}-dead`);
      css.highlights.delete(`${this.name}-burn`);
    }
    this.dead = null;
    this.burn = null;
    this.order = [];
    this.styleEl?.remove();
    document.documentElement.classList.remove(`${this.name}-on`);
    if (!this.hadClass && !document.documentElement.getAttribute('class')) document.documentElement.removeAttribute('class');
  }
}
