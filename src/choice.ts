import { keep, kept } from './kept';
import type { PadButton } from './pad';

type Drawn = string | Node | readonly (string | Node)[];

/**
 * One of several, chosen with a button for each: the hero, the map, how hard it is. It marks the chosen one, locks what
 * may not be had yet, and keeps it for the next visit. What the buttons look like is up to the game.
 *
 * The chosen button has `aria-pressed="true"`, a locked one `disabled`, and each its value in `data-value`. Mouse, touch and
 * keys use them like any button, and so does a gamepad, with a `Shell` or a `Menu`.
 *
 * Buttons that are in `box` already, with `data-value`, are used as they are. The others are made, in the order of `of`.
 */
export class Choice<T extends string | number | boolean> {
  private at: T;
  private buttons = new Map<T, HTMLButtonElement>();

  /**
   * `of` are the values, `usual` is the one to begin with, unless it is the first. `save` is the name under which it is kept; it must be this one's own, and
   * never change. A game that keeps it itself gives what it has kept as `was`, which may be anything: what is not in the list is not taken.
   *
   * `may` says whether one may be chosen now. Where the chosen one no longer may, `usual` takes its place, or the first that may.
   * `draw` gives what is in a button, words or elements, and can give the button a class. `name` is what one is called where its button shows only a picture.
   * `change` runs whenever another one is chosen, `hand` says whether the player did it. It does not run for what is there in the beginning.
   * `press` runs with each press, also on the one that is chosen already, such as for a click that is heard, and `twice` with a double click, such as to start at once.
   * `key` and `pad` give a button a key and a button of the gamepad of its own, see `Shortcuts`; for the next and the one before, write them on `box`.
   * With `row` the focus is only on the chosen one, left and right choose at once, and up and down lead to the next row, for short lists such as how hard it is. Without it each button is a place of its own.
   */
  constructor(private box: HTMLElement, private how: {
    of: readonly T[] | (() => readonly T[]); usual?: T; save?: string; was?: unknown;
    may?: (value: T) => boolean; draw?: (value: T, button: HTMLButtonElement) => Drawn; name?: (value: T) => string;
    change?: (value: T, hand: boolean) => void; key?: (value: T) => string | undefined; pad?: (value: T) => PadButton | undefined; row?: boolean; press?: (value: T) => void; twice?: (value: T) => void;
  }) {
    const was = how.save ? kept(how.save).value : how.was;
    this.at = this.fit(was as T);
    if (!box.hasAttribute('role')) box.setAttribute('role', 'group');
    if (how.row) box.dataset.row = '';
    box.addEventListener('click', this.click);
    box.addEventListener('dblclick', this.double);
    this.lay();
  }

  /** What is chosen. What is not in the list, or may not be chosen now, is not taken. */
  get value(): T { return this.at; }
  set value(v: T) { if (this.able(v)) this.set(v, false); }

  /** Asks everything again: call it when the language, what is locked or the list has changed. The buttons stay, and the focus with them. */
  show(): void {
    const to = this.fit(this.at), other = to !== this.at;
    this.at = to;
    this.lay();
    if (!other) return;
    this.keep();
    this.how.change?.(to, false);
  }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { this.box.removeEventListener('click', this.click); this.box.removeEventListener('dblclick', this.double); }

  private all(): readonly T[] { const { of } = this.how; return typeof of === 'function' ? of() : of; }
  private able(v: T): boolean { return this.all().includes(v) && this.how.may?.(v) !== false; }
  /** The nearest to it that may be chosen. Where nothing may, such as for a guest who only looks on, it stays. */
  private fit(v: T): T {
    const { usual } = this.how, all = this.all();
    if (this.able(v)) return v;
    if (usual !== undefined && this.able(usual)) return usual;
    return all.find((o) => this.able(o)) ?? (all.includes(v) ? v : (usual ?? all[0]!));
  }
  private set(v: T, hand: boolean): void {
    if (v === this.at) return;
    this.at = v;
    this.mark();
    this.keep();
    this.how.change?.(v, hand);
  }
  private keep(): void { if (this.how.save) keep(this.how.save, { value: this.at }); }
  private mark(): void { for (const [v, b] of this.buttons) { b.setAttribute('aria-pressed', String(v === this.at)); if (this.how.row) b.tabIndex = v === this.at ? 0 : -1; } }

  private lay(): void {
    const { box, how } = this, old = this.buttons, there = Array.from(box.querySelectorAll<HTMLButtonElement>('[data-value]'));
    this.buttons = new Map();
    for (const v of this.all()) {
      let b = old.get(v) ?? there.find((e) => e.dataset.value === String(v));
      const made = !b;
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.dataset.value = String(v); }
      this.buttons.set(v, b);
      b.disabled = how.may?.(v) === false;
      if (how.key) hot(b, 'hot', how.key(v));
      if (how.pad) hot(b, 'hotPad', how.pad(v));
      if (how.name) { b.title = how.name(v); b.setAttribute('aria-label', b.title); }
      if (how.draw) fill(b, how.draw(v, b)); else if (made) b.textContent = how.name?.(v) ?? String(v);
    }
    const now = [...this.buttons.values()];
    for (const b of new Set([...there, ...old.values()])) if (!now.includes(b)) b.remove();
    // Moving a button takes the focus away, so only where the order is another one.
    const own = now.filter((b) => !b.parentElement || b.parentElement === box), is = Array.from(box.children).filter((e) => own.includes(e as HTMLButtonElement));
    if (own.length !== is.length || own.some((b, i) => b !== is[i])) { const had = document.activeElement; box.append(...own); if (own.includes(had as HTMLButtonElement)) (had as HTMLElement).focus({ preventScroll: true }); }
    this.mark();
  }

  private hit(e: Event): T | undefined {
    const b = (e.target as Element).closest?.('[data-value]');
    for (const [v, o] of this.buttons) if (o === b && !o.disabled) return v;
    return undefined;
  }
  private click = (e: Event): void => {
    const v = this.hit(e);
    // It may have been locked since it was shown.
    if (v === undefined || !this.able(v)) return;
    this.how.press?.(v);
    this.set(v, true);
  };
  private double = (e: Event): void => { const v = this.hit(e); if (v !== undefined && v === this.at) this.how.twice?.(v); };
}

const hot = (b: HTMLElement, what: 'hot' | 'hotPad', code: string | undefined): void => { if (!code) delete b.dataset[what]; else if (b.dataset[what] !== code) b.dataset[what] = code; };
/** Plain words are only written where they differ: a panel that fits itself looks again at each change. */
const fill = (b: HTMLElement, what: Drawn): void => {
  if (typeof what !== 'string') b.replaceChildren(...(what instanceof Node ? [what] : what));
  else if (b.textContent !== what || b.childElementCount) b.textContent = what;
};
