import { stepping } from './steps';

/**
 * A panel of the page that fits into the window, however large the letters, long the language or small the phone,
 * so that nobody has to scroll to find the button that begins. It looks again when the window changes, a phone is
 * turned, the panel opens or something in it changes.
 *
 * Give the panel `data-fit` and each part that not everybody needs `data-fold` with its name. While there is
 * room, everything is shown. If not, the panel gets `data-tight`, for the styles to save space. If that is not
 * enough, the parts become buttons, the last one first, until the rest fits. A button says what is chosen in
 * its part, and opens it as a page of its own.
 *
 * The buttons are `[data-unfold]`, together in the element with `data-folds`, or in a new one before the first part.
 * The button that leads back is `[data-fold-close]` with the text of the panel's `data-close`. A part with
 * `data-once` closes by itself as soon as something is chosen. What is chosen is what has `aria-pressed` or
 * `aria-checked`, unless the part says it in `data-now`.
 *
 * `Shell` makes one for every panel with `data-fit`.
 */
export class Fit {
  /** The part that is open as a page of its own, or null. */
  get open(): HTMLElement | null { return this.at; }

  private at: HTMLElement | null = null;
  private folds: { part: HTMLElement; button: HTMLButtonElement }[] = [];
  private bar: HTMLElement | null;
  /** Whether the bar was made here. */
  private own = false;
  private end = document.createElement('button');
  private size: ResizeObserver;
  private words: MutationObserver;
  private on = true;
  private again = (): void => { if (this.on) this.lay(); };

  constructor(private panel: HTMLElement) {
    base(panel);
    panel.dataset.fit ??= '';
    this.bar = panel.querySelector('[data-folds]');
    this.end.type = 'button';
    this.end.dataset.foldClose = '';
    this.end.dataset.back = 'own';
    this.end.addEventListener('click', () => this.close());
    this.size = new ResizeObserver(this.again);
    // The outer box: saving space changes the padding, and the browser would tell of that as an error, "ResizeObserver loop".
    this.size.observe(panel, { box: 'border-box' });
    this.words = new MutationObserver(this.again);
    panel.addEventListener('load', this.again, true);
    panel.addEventListener('click', this.chosen);
    document.fonts?.ready.then(this.again);
    this.lay();
  }

  /** Opens a part that is folded. */
  show(part: HTMLElement): void {
    if (!this.folds.some((f) => f.part === part) || !part.hasAttribute('data-folded')) return;
    this.at = part;
    this.lay();
    this.panel.scrollTop = 0;
    (part.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]') ?? part.querySelector<HTMLElement>('button, input, select, a[href]') ?? this.end).focus({ preventScroll: true });
  }

  /** Goes back from an open part to the panel. False when none was open, for what Escape does then. */
  close(): boolean {
    const { at } = this;
    if (!at) return false;
    this.at = null;
    this.lay();
    this.folds.find((f) => f.part === at)?.button.focus({ preventScroll: true });
    return true;
  }

  /** Looks again. Only needed after a change that the panel cannot see, such as another style sheet. */
  lay(): void {
    const { panel } = this;
    // Closed: the next time it begins at its first page.
    if (!panel.clientHeight) { this.at = null; return; }
    this.words.disconnect();
    const top = panel.scrollTop, focus = (panel.getRootNode() as Document | ShadowRoot).activeElement;
    this.find();
    const { folds, at } = this;
    let n = 0;
    this.put(null, 0, false);
    if (this.over()) {
      this.put(null, 0, true);
      while (n < folds.length && this.over()) this.put(null, ++n, true);
    }
    if (at && at.isConnected && folds.findIndex((f) => f.part === at) >= folds.length - n) {
      this.put(at, n, false);
      if (this.over()) this.put(at, n, true);
    } else this.at = null;
    panel.scrollTop = top;
    // The part in which the player was has just become a button.
    if (focus && focus !== panel && panel.contains(focus) && !focus.getClientRects().length) folds.find((f) => f.part.contains(focus))?.button.focus({ preventScroll: true });
    this.words.observe(panel, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'aria-pressed', 'aria-checked', 'data-fold', 'data-now', 'data-close'] });
  }

  /** Stops looking and shows everything. */
  stop(): void {
    this.size.disconnect(); this.words.disconnect();
    this.panel.removeEventListener('load', this.again, true);
    this.panel.removeEventListener('click', this.chosen);
    this.on = false;
    this.at = null;
    this.put(null, 0, false);
    for (const f of this.folds) f.button.remove();
    this.folds = [];
    if (this.own) this.bar?.remove();
  }

  private over(): boolean { return this.panel.scrollHeight > this.panel.clientHeight + 1; }

  private chosen = (e: Event): void => {
    // By the way the click took: what was clicked may have been drawn anew since.
    const { at } = this, path = e.composedPath(), inside = at ? path.slice(0, path.indexOf(at) + 1) : [];
    if (at?.hasAttribute('data-once') && !stepping() && inside.some((el) => (el as Element).matches('[aria-pressed], [aria-checked]'))) this.close();
  };

  /** The parts there are now, each with its button. */
  private find(): void {
    const parts = Array.from(this.panel.querySelectorAll<HTMLElement>('[data-fold]')).filter((p) => !p.hidden);
    if (parts.length && !this.bar) {
      this.own = true;
      this.bar = document.createElement('div');
      this.bar.dataset.folds = '';
      parts[0]!.before(this.bar);
    }
    const old = this.folds;
    this.folds = parts.map((part) => old.find((f) => f.part === part) ?? { part, button: this.button(part) });
    for (const f of old) if (!parts.includes(f.part)) { f.button.remove(); f.part.removeAttribute('data-folded'); }
    this.folds.forEach(({ button }, i) => { if (this.bar!.children[i] !== button) this.bar!.insertBefore(button, this.bar!.children[i] ?? null); });
    for (const { part, button } of this.folds) {
      const [name, now] = button.children as unknown as HTMLElement[];
      // Folded, its shortcut opens it.
      for (const hot of ['hot', 'hotPad', 'hotAct']) { const s = part.dataset[hot]; if (s === undefined) delete button.dataset[hot]; else if (button.dataset[hot] !== s) button.dataset[hot] = s; }
      write(name!, part.dataset.fold!);
      write(now!, part.dataset.now ?? Array.from(part.querySelectorAll<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]'), (e) => e.textContent!.trim() || e.ariaLabel || e.title).filter(Boolean).join(' · '));
    }
    write(this.end, this.panel.dataset.close ?? 'OK');
  }

  private button(part: HTMLElement): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.unfold = part.id;
    b.append(document.createElement('span'), document.createElement('b'));
    b.addEventListener('click', () => this.show(part));
    return b;
  }

  /** Shows the panel, or one part of it, with the last `n` parts folded. */
  private put(at: HTMLElement | null, n: number, tight: boolean): void {
    const { panel, folds, bar, end } = this;
    panel.toggleAttribute('data-tight', tight);
    panel.toggleAttribute('data-open', !!at);
    for (const el of panel.querySelectorAll('[data-away]')) el.removeAttribute('data-away');
    // The buttons stay where they are, or the focus would be lost.
    folds.forEach(({ part, button }, i) => {
      const folded = i >= folds.length - n;
      part.toggleAttribute('data-folded', folded);
      part.toggleAttribute('data-unfolded', part === at);
      button.toggleAttribute('data-away', !folded);
    });
    bar?.toggleAttribute('data-away', !n);
    if (!at) return end.remove();
    at.after(end);
    for (let el: Element = at; el !== panel; el = el.parentElement!) for (const other of el.parentElement!.children) if (other !== el && other !== end) other.setAttribute('data-away', '');
  }
}

const write = (el: HTMLElement, text: string): void => { if (el.textContent !== text) el.textContent = text; };

/**
 * The styles to begin with, once for each page. They lie in a layer, so whatever the game writes wins, except for
 * what is hidden here. `--safe-t`, `--safe-r`, `--safe-b` and `--safe-l` are what the notch and the rounded
 * corners of a phone take away at the top, right, bottom and left, for anything else at the edge of the screen.
 */
export function base(where: Node = document): void {
  const root = where.getRootNode() as Document | ShadowRoot, to = 'head' in root ? root.head : root;
  if (!to || to.querySelector?.('style[data-syndroo]')) return;
  const style = document.createElement('style');
  style.dataset.syndroo = '';
  style.textContent = `@layer syndroo{
:root,:host{--safe-t:env(safe-area-inset-top,0px);--safe-r:env(safe-area-inset-right,0px);--safe-b:env(safe-area-inset-bottom,0px);--safe-l:env(safe-area-inset-left,0px)}
[data-fit]{position:fixed;inset:0;box-sizing:border-box;overflow:auto;display:grid;align-content:safe center;justify-items:center;gap:16px;padding:calc(16px + var(--safe-t)) calc(16px + var(--safe-r)) calc(16px + var(--safe-b)) calc(16px + var(--safe-l));text-align:center}
[data-fit][data-tight]{gap:8px;padding:calc(8px + var(--safe-t)) calc(12px + var(--safe-r)) calc(8px + var(--safe-b)) calc(12px + var(--safe-l))}
[data-fit][hidden],[data-folded]:not([data-unfolded]),[data-away]{display:none!important}
[data-folds]{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:100%}
[data-unfold]{display:grid;min-height:44px;max-width:min(100%,20em);align-content:center;text-align:left}
[data-unfold]>*{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
[data-unfold]>:empty{display:none}
[data-unfolded]:before{content:attr(data-fold);grid-column:1/-1;flex-basis:100%;font-weight:900}
[data-fold-close]{min-width:88px;min-height:44px}
}`;
  to.prepend(style);
}
