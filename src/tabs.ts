import { keep, kept } from './kept';
import { able } from './steps';

const all = new WeakMap<Element, Tabs>();
/** Those in a panel. */
export const tabsIn = (root: HTMLElement): Tabs[] => Array.from(root.querySelectorAll('[data-tabs]'), (e) => all.get(e)!).filter(Boolean);

/**
 * One panel in several pages, each behind a button with its name, so that no page is long. `box` holds the buttons, each with the id of its page in
 * `data-tab`. One page is shown at a time; what was chosen on the others stays, and each remembers where the focus was.
 *
 * A finger or a mouse presses the button. On a row of them left and right change the page at once, and `data-hot`, `data-hot-less` and the
 * same for the gamepad on `box` do so from anywhere in the panel, see `Shortcuts`. For pages of a long grid that follow a finger there is `Pager`; both can be in one panel, with keys of their own.
 */
export class Tabs {
  /** The id of the page that is shown. */
  get now(): string { return this.at; }
  private at = '';
  private tabs: HTMLElement[];
  private spots = new Map<string, HTMLElement>();
  private offs: (() => void)[] = [];

  /** `save` is the name under which the page is kept for the next visit. Else it begins with the one whose button has `aria-selected="true"`, or the first. `change` runs when another one is shown. */
  constructor(private box: HTMLElement, private how: { save?: string; change?: (page: string) => void } = {}) {
    this.tabs = Array.from(box.querySelectorAll<HTMLElement>('[data-tab]'));
    const on = (to: HTMLElement, type: string, fn: (e: Event) => void) => { to.addEventListener(type, fn); this.offs.push(() => to.removeEventListener(type, fn)); };
    box.dataset.tabs = box.dataset.row = '';
    box.setAttribute('role', 'tablist');
    for (const t of this.tabs) {
      const name = t.dataset.tab!, page = this.page(name);
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-controls', name);
      page?.setAttribute('role', 'tabpanel');
      if (page) on(page, 'focusin', (e) => this.spots.set(name, e.target as HTMLElement));
    }
    on(box, 'click', (e) => { const t = (e.target as Element).closest<HTMLElement>('[data-tab]'); if (t && this.tabs.includes(t)) this.show(t.dataset.tab!); });
    const was = how.save ? kept(how.save).page : undefined, has = (n: unknown) => this.tabs.some((t) => t.dataset.tab === n);
    this.at = has(was) ? (was as string) : (this.tabs.find((t) => t.ariaSelected === 'true') ?? this.tabs[0])?.dataset.tab ?? '';
    all.set(box, this);
    this.lay(this.at);
  }

  /** Shows a page. The focus goes along when it was on the one before. */
  show(name: string): void {
    if (name === this.at || !this.tabs.some((t) => t.dataset.tab === name)) return;
    const old = this.page(this.at), along = !!old?.contains((old.getRootNode() as Document | ShadowRoot).activeElement);
    this.at = name;
    this.lay(name);
    if (this.how.save) keep(this.how.save, { page: name });
    if (along) {
      const there = able(this.page(name)!), spot = this.spots.get(name);
      (there.find((e) => e === spot) ?? there.find((e) => 'first' in e.dataset) ?? there[0])?.focus({ preventScroll: true });
    }
    this.how.change?.(name);
  }
  /** Runs it once with each page shown, and then all is as before. For tests. */
  each(fn: (page: string) => void): void { try { for (const t of this.tabs) { this.lay(t.dataset.tab!); fn(t.dataset.tab!); } } finally { this.lay(this.at); } }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { for (const off of this.offs) off(); this.offs = []; all.delete(this.box); }

  private page(name: string): HTMLElement | null { return (this.box.getRootNode() as Document | ShadowRoot).getElementById(name); }
  private lay(name: string): void {
    for (const t of this.tabs) {
      const on = t.dataset.tab === name, page = this.page(t.dataset.tab!);
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (page) page.hidden = !on;
    }
  }
}
