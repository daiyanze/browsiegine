import { Controls } from './controls';
import type { Bound, Device } from './controls';
import { Fit, base } from './fit';
import { Menu, WAYS } from './menu';
import { picture } from './picture';
import { FIELD, typed } from './typing';

/** The screens that every game has. While `play` is shown no panel is open. */
export type Screen = 'title' | 'play' | 'paused' | 'done';

/**
 * What is around a game: the title, the pause and the end as panels of the page, of which one is open at a time.
 * The game stops by itself when the player looks at another tab or window, or the gamepad in use is gone, and
 * waits until the player goes on. Panels can be used with mouse, touch, arrow keys and gamepad, and the hints
 * change with what the player uses.
 *
 * While nobody touches anything on the title, the pause or the end for a while, fewer pictures are drawn, see `picture.doze`.
 *
 * It makes the `Controls` and a `Menu` and reads both: call `read` once for every picture, before the steps, and
 * `controls.flush` after each step. Where there is an `Input`, make this before its `attach`, and a `Typing` before this.
 *
 * A panel with `data-fit` is made to fit into the window, see `Fit`. Escape and the back button of a gamepad then
 * close the part that is open before they do anything else.
 *
 * For the styles, the body says which screen is open in `data-screen` and what the player uses in `data-device`.
 */
export class Shell<S extends string, A extends string = never> {
  readonly controls: Controls<A | 'pause'>;
  /** The screen that is open. */
  get now(): S | Screen { return this.at; }
  /** Whether the player steers the game now. */
  get playing(): boolean { return this.at === 'play' && !this.how.front?.(); }
  /** Whether the rules go on: during a round, and with friends also while the player looks at the pause page. */
  get going(): boolean { return this.round || (this.at === 'paused' && this.how.alone?.() === false); }
  /** What lies in front of the screens now, or null. */
  get front(): HTMLElement | null { return this.how.front?.() ?? null; }
  /** What the player used last, for which hints to show. */
  get device(): Device { return this.controls.device; }

  private at: S | Screen;
  /** Where the pause goes back to. */
  private from: S | Screen = 'play';
  private menu: Menu;
  /** Keys that are down, and those of them that were already down when the screen opened. */
  private held = new Set<string>();
  private stale = new Set<string>();
  private offs: (() => void)[] = [];
  private fits = new Map<HTMLElement, Fit>();

  /**
   * `screens` are the panels: `title`, `paused` and `done`, and others with names of your own. `acts` are the
   * actions of the game, as for `Controls`. `pause` is there already, on P and the menu button; Escape always pauses.
   *
   * `first` is the screen to begin with, unless it is the title. `during` names screens of your own that belong to a round, such as
   * the choice of an upgrade: they can be paused, and the pause leads back to them. `front` gives a panel that
   * lies in front of everything, such as settings, or null. `back` runs when the player wants to go back there or
   * on a screen of your own. `alone` says whether the round may stand still; with friends it does not, and nothing pauses by itself.
   *
   * `change` runs with each `show`, before the focus goes into the panel. `hints` runs when the hints may be out
   * of date; those with `data-act` and `data-cap` are written already. The rest is for `Controls`.
   */
  constructor(private screens: Record<S, HTMLElement> & Record<Exclude<Screen, 'play'>, HTMLElement>, acts: Record<A, Bound>, private how: {
    first?: S; during?: S[]; front?: () => HTMLElement | null; back?: () => void; alone?: () => boolean;
    change?: (now: S | Screen, was: S | Screen) => void; hints?: (device: Device) => void;
  } & Omit<ConstructorParameters<typeof Controls<A>>[1], 'on' | 'change'> = {}) {
    this.at = how.first ?? 'title';
    this.lay();
    const { thumbs, save, names, more } = how, all = { pause: { keys: ['KeyP'], pad: ['menu'] }, ...acts } as Record<A | 'pause', Bound>;
    all.pause = { ...all.pause, run: () => { if (how.front?.()) return; if (this.at === 'paused') this.resume(); else this.pause(); } };
    this.controls = new Controls(all, { thumbs, save, names, more, on: () => this.playing, change: (lost) => { this.hint(); if (lost) this.pause(); } });
    this.menu = new Menu(this.controls.pad, () => this.panel, () => this.back());
    this.listen();
    document.body.dataset.device = this.device;
    this.controls.caps();
    base();
    for (const el of new Set([...document.querySelectorAll<HTMLElement>('[data-fit]'), ...Object.values<HTMLElement>(screens).filter((e) => 'fit' in e.dataset)])) this.fits.set(el, new Fit(el));
  }

  private listen(): void {
    const on = (to: EventTarget, type: string, fn: (e: any) => void, passive = true) => {
      const opts = { capture: true, passive };
      to.addEventListener(type, fn, opts);
      this.offs.push(() => to.removeEventListener(type, fn, opts));
    };
    on(window, 'keydown', (e: KeyboardEvent) => {
      const code = e.code || e.key;
      // Whoever still holds the jump when the game ends does not mean the button that is there now.
      if (e.repeat && this.stale.has(code)) return e.preventDefault();
      this.stale.delete(code);
      this.held.add(code);
      if (typed(e) || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (code === 'Escape') { if (!e.repeat && !this.shut()) { if (this.round && !this.how.front?.()) this.pause(); else if (this.at !== 'done' || this.how.front?.()) this.back(); } return; }
      const way = WAYS[code];
      if (way && this.panel && !writes(e.composedPath()[0] as Element) && this.menu.move(way)) e.preventDefault();
    }, false);
    on(window, 'keyup', (e: KeyboardEvent) => { const code = e.code || e.key; this.held.delete(code); if (this.stale.delete(code)) e.preventDefault(); }, false);
    // Buttons are heard here too when the focus leaves them. On a phone it also comes when the keyboard or a message of the system opens.
    on(window, 'blur', (e: Event) => { if (e.target !== window) return; this.held.clear(); this.stale.clear(); if (this.device !== 'touch') this.leave(); });
    on(document, 'visibilitychange', () => { if (document.hidden) this.leave(); });
    // An iPhone sends no touches into a frame in which only the window listens.
    on(document.body, 'touchstart', () => {});
  }

  private get round(): boolean { return this.at === 'play' || !!this.how.during?.includes(this.at as S); }
  private get panel(): HTMLElement | null { return this.how.front?.() ?? (this.at === 'play' ? null : this.screens[this.at as S]); }
  /** The player is away. */
  private leave(): void { if (this.how.alone?.() !== false) this.pause(); }
  /** Closes the part of a panel that lies open, if there is one. */
  private shut(): boolean { const { panel } = this; return !!panel && !!this.fits.get(panel)?.close(); }
  private back(): void {
    if (this.shut()) return;
    if (!this.how.front?.()) {
      if (this.at === 'paused') return this.resume();
      if (this.at === 'done') return this.show('title');
    }
    this.how.back?.();
  }
  private hint(): void {
    document.body.dataset.device = this.device;
    this.controls.caps();
    this.how.hints?.(this.device);
  }
  /** On these screens the game waits for the player, and need not draw as often when nobody is there. Others may be films. */
  private rest(): void { picture.calm = !this.going && (this.at === 'title' || this.at === 'paused' || this.at === 'done'); }
  private lay(): void {
    this.rest();
    for (const s of Object.keys(this.screens) as S[]) this.screens[s].hidden = s !== this.at;
    document.body.dataset.screen = this.at;
  }

  /** Opens a screen and closes the one before. What the player held is let go. */
  show(next: S | Screen): void {
    const was = this.at;
    this.shut();
    this.at = next;
    this.lay();
    this.controls.cancel();
    this.controls.clear();
    this.stale = new Set(this.held);
    this.how.change?.(next, was);
    // The game may have gone somewhere else at once.
    if (this.at !== next) return;
    this.controls.caps();
    if (next === 'play') return (document.activeElement as HTMLElement | null)?.blur();
    const root = this.screens[next as S];
    if (next === was) return;
    root.scrollTop = 0;
    if (this.device !== 'touch' && !root.contains(document.activeElement)) this.menu.first(root)?.focus({ preventScroll: true });
  }
  /** Stops the round, if there is one. */
  pause(): void { if (this.round) { this.from = this.at; this.show('paused'); } }
  /** Goes on where it was paused. */
  resume(): void { if (this.at === 'paused') this.show(this.from); }
  /** Looks at everything the player does. Call once for every picture, before the steps, with the seconds since the last one. */
  read(dt: number): void { this.rest(); this.controls.read(); this.menu.read(dt); }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { picture.calm = false; for (const off of this.offs) off(); this.offs = []; for (const f of this.fits.values()) f.stop(); this.controls.close(); delete document.body.dataset.screen; delete document.body.dataset.device; }
}

/** Whether the arrow keys already do something there. */
const writes = (el: Element | undefined): boolean => !!el?.matches?.(FIELD) && !el.matches('[type="checkbox"], [type="button"], [type="submit"], [type="reset"]');
