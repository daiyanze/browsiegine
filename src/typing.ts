/** The one that is open now. There is never more than one. */
let now: { area: HTMLElement; close(): void } | null = null;
const hushed = new Set<() => void>();

/** Whether this happened in a `Typing` that is open, and so is not for the game. */
export const typed = (e: Event): boolean => !!now && e.composedPath().includes(now.area);
/** A press anywhere else ends the typing. */
export const pressed = (e: Event): void => { if (now && !typed(e)) now.close(); };
/** Runs when typing begins, for what is held down to be let go. Returns what stops it again. */
export const whenTyping = (fn: () => void): (() => void) => { hushed.add(fn); return () => { hushed.delete(fn); }; };

export const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const ABLE = 'button, a[href], summary, [tabindex="0"]';

/**
 * A line to type in during a game, such as for a `Chat`. The Enter key opens it, says what was typed and
 * closes it again; Escape or a press elsewhere closes it and keeps what is there. While it is open the
 * game gets no keys, and what `Keys` and `Input` held down is let go.
 *
 * The Enter that picks a word in Chinese, Japanese or Korean says nothing. Phones have no Enter
 * key before the line is open: give them a button that calls `open`. It has to be called from a press,
 * or they show no keyboard. Letters smaller than 16 pixels make an iPhone zoom in.
 *
 * Where there is an `Input`, make this before its `attach`.
 */
export class Typing {
  /** What is shown and hidden: the form around the line, or the line itself. */
  private area: HTMLElement;
  private offs: (() => void)[] = [];
  /** Whether the focus was moved with the Tab key. */
  private tabbed = false;

  /**
   * `box` belongs to the page. In a form, all of the form is shown and hidden, and its other buttons
   * leave the keyboard of a phone open. `say` gets what was typed; when it returns false, the line stays open as it is.
   * Enter opens it only while `on` says so. `change` runs after it was opened or closed.
   */
  constructor(private box: HTMLInputElement, private how: { on: () => boolean; say: (text: string) => boolean | void; change?: (open: boolean) => void }) {
    const area = (this.area = box.form ?? box);
    area.hidden = true;
    box.enterKeyHint = 'send';
    box.autocomplete = 'off';
    const listen = <K extends keyof HTMLElementEventMap>(to: Window | HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, capture = false) => {
      to.addEventListener(type, fn as EventListener, { capture });
      this.offs.push(() => to.removeEventListener(type, fn as EventListener, { capture }));
    };
    listen(window, 'pointerdown', (e) => { this.tabbed = false; if (this.active) pressed(e); }, true);
    listen(window, 'keydown', (e) => {
      if (e.code === 'Tab') this.tabbed = true;
      if (now || e.key !== 'Enter' || e.repeat || busy(e) || e.ctrlKey || e.metaKey || e.altKey || !how.on() || this.taken()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.open();
    }, true);
    listen(area, 'keydown', (e) => {
      // The game does not hear of it. That a key was let go it may hear, for one that was held before.
      e.stopPropagation();
      if (busy(e)) return;
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      else if (e.key === 'Enter' && e.target === box) { e.preventDefault(); if (!e.repeat) this.send(); }
    });
    listen(area, 'keypress', (e) => e.stopPropagation());
    listen(area, 'submit', (e) => { e.preventDefault(); this.send(); });
    // A press on another button of the form must not take the focus away, and the keyboard with it.
    listen(area, 'mousedown', (e) => { if (!(e.target as Element).closest(FIELD)) e.preventDefault(); });
    // The focus also goes when the player looks at another window, and comes back by itself.
    listen(area, 'focusout', (e) => { if (this.active && document.hasFocus() && !area.contains(e.relatedTarget as Node | null)) this.close(); });
  }

  /** Whether the player is typing now. */
  get active(): boolean { return now?.area === this.area; }
  /** What is typed so far. */
  get text(): string { return this.box.value; }
  set text(text: string) { this.box.value = text; }

  open(): void {
    if (this.active) return;
    now?.close();
    now = { area: this.area, close: () => this.close() };
    for (const fn of [...hushed]) fn();
    this.area.hidden = false;
    this.box.focus({ preventScroll: true });
    this.how.change?.(true);
  }
  /** What was typed stays for the next time. */
  close(): void {
    if (!this.active) return;
    now = null;
    this.box.blur();
    this.area.hidden = true;
    this.how.change?.(false);
  }
  /** Says what was typed, as the Enter key does. With nothing typed it only closes. */
  send(): void {
    if (!this.active) return;
    if (this.text.trim() && this.how.say(this.text) === false) return;
    this.text = '';
    this.close();
  }
  /** Stops listening, for a game that ends while its page stays open. */
  remove(): void { this.close(); for (const off of this.offs) off(); this.offs = []; }

  /** Whether the Enter key is for something else: another field, or a button reached with the Tab key. */
  private taken(): boolean {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return !!el && (el.matches(FIELD) || (this.tabbed && el.matches(ABLE)));
  }
}

/** Whether the key is for the list of words of an input method. Safari has already ended that by the time of the key, but still says 229. */
const busy = (e: KeyboardEvent): boolean => e.isComposing || e.keyCode === 229;
