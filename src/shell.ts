import { Controls } from './controls';
import type { Bound, Device } from './controls';
import { Fit, base } from './fit';
import { Menu } from './menu';
import { picture } from './picture';
import { Shortcuts } from './shortcuts';
import type { Also, Trouble } from './shortcuts';
import { typed } from './typing';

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
 * Keys for the buttons in the panels are written in the page, see `Shortcuts`: `data-hot` presses one at once, and `data-back` is the one that leads back.
 *
 * For the styles, the body says which screen is open in `data-screen` and what the player uses in `data-device`.
 */
export class Shell<S extends string, A extends string = never> {
  readonly controls: Controls<A | 'pause'>;
  /** Keys for what is in the panels, written there as `data-hot` and `data-back`. */
  readonly shortcuts: Shortcuts;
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
  /** The screens through which the player came here, this one last. */
  private trail: (S | Screen)[];
  /** Where the focus was on each. */
  private spots = new Map<S | Screen, HTMLElement>();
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
    this.trail = [this.at];
    this.lay();
    const { thumbs, save, names, more } = how, all = { pause: { keys: ['KeyP'], pad: ['menu'] }, ...acts } as Record<A | 'pause', Bound>;
    all.pause = { ...all.pause, run: () => { if (how.front?.()) return; if (this.at === 'paused') this.resume(); else this.pause(); } };
    this.hold();
    this.controls = new Controls(all, { thumbs, save, names, more, on: () => this.playing, change: (lost) => { this.hint(); if (lost) this.pause(); } });
    this.menu = new Menu(this.controls.pad, () => this.panel, () => this.back());
    this.listen();
    this.shortcuts = new Shortcuts(this.controls, { open: () => this.panel, back: () => this.leadBack(), escape: false, busy: (act) => act !== 'pause' || (!how.front?.() && (this.round || this.at === 'paused')) });
    document.body.dataset.device = this.device;
    this.controls.caps();
    base();
    for (const el of new Set([...document.querySelectorAll<HTMLElement>('[data-fit]'), ...Object.values<HTMLElement>(screens).filter((e) => 'fit' in e.dataset)])) this.fits.set(el, new Fit(el));
  }

  private on(to: EventTarget, type: string, fn: (e: any) => void, passive = true): void {
    const opts = { capture: true, passive };
    to.addEventListener(type, fn, opts);
    this.offs.push(() => to.removeEventListener(type, fn, opts));
  }
  /** Before the `Controls` hear of a key, which may open a screen with it. */
  private hold(): void {
    this.on(window, 'keydown', (e: KeyboardEvent) => { const code = e.code || e.key; if (e.repeat && this.stale.has(code)) return; this.stale.delete(code); this.held.add(code); });
  }
  private listen(): void {
    const on = this.on.bind(this);
    on(window, 'keydown', (e: KeyboardEvent) => {
      const code = e.code || e.key;
      // Whoever still holds the jump when the game ends does not mean the button that is there now.
      if (e.repeat && this.stale.has(code)) return e.preventDefault();
      if (typed(e) || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (code === 'Escape') { if (!e.repeat && !this.shut()) { const { way } = this.shortcuts, front = this.how.front?.(); if (this.round && !front && !way) this.pause(); else if (this.at !== 'done' || front || way) this.back(); } return; }
      if (this.menu.key(e)) e.preventDefault();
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
  /** Goes back, as Escape and the back button of a gamepad do: closes what is open in front, else presses the button with `data-back`, else goes on from the pause and from the end to the title. */
  back(): void {
    if (this.shut()) return;
    const { way } = this.shortcuts, { front, back } = this.how;
    // A game that closes what lies in front itself does so.
    if (way && !(front?.() && back)) return way.click();
    if (!front?.()) {
      if (this.at === 'paused') return this.resume();
      if (this.at === 'done') return this.show('title');
    }
    back?.();
  }
  /** What a button with `data-back` does: from a screen of the game's own it leads to the one before. */
  private leadBack(): void {
    if (this.how.front?.() || this.at === 'title') return this.how.back?.();
    if (this.at === 'paused') return this.resume();
    const to = this.at === 'done' ? 'title' : this.trail[this.trail.length - 2] ?? 'title', spot = this.spots.get(to);
    this.show(to);
    if (this.at === to && this.device !== 'touch' && spot?.getClientRects().length) spot.focus({ preventScroll: true });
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
    const was = this.at, { trail } = this, focus = document.activeElement as HTMLElement | null, i = trail.indexOf(next);
    if (focus && this.panel?.contains(focus)) this.spots.set(was, focus); else this.spots.delete(was);
    if (next === 'title' || next === 'play' || next === 'done') trail.length = 0; else if (i >= 0) trail.length = i;
    trail.push(next);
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
    this.shortcuts.show();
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
  /** What is wrong with the keys of the panel that is open, for a test, see `check` of `Shortcuts`. The title needs no way back. */
  check(also: Also = {}): Trouble[] { return this.shortcuts.check(also).filter((t) => t.what !== 'back' || this.at !== 'title' || !!this.front); }
  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { picture.calm = false; for (const off of this.offs) off(); this.offs = []; for (const f of this.fits.values()) f.stop(); this.shortcuts.close(); this.controls.close(); delete document.body.dataset.screen; delete document.body.dataset.device; }
}
