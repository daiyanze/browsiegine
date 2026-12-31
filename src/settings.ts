import type { Controls } from './controls';
import { keep, kept } from './kept';
import { Menu } from './menu';

/** What a player can set. `keys` stands for the choices of keys and buttons, which `Controls` keeps itself. */
export type Setting = 'sound' | 'music' | 'muted' | 'rumble' | 'lang' | 'keys';
/** What is set for many games at once, by the page around them. All of it may be left out. */
export interface Host {
  /** How loud the whole game is, 0 to 1, on top of what the player sets in it. */
  volume?: number;
  /** Silent, whatever is set in the game. */
  muted?: boolean;
  /** False: nothing shakes, whatever is set in the game. */
  rumble?: boolean;
  /** The language, if the game speaks it. The player cannot choose another one in the game then. */
  lang?: string;
  /** Keys to begin with, by action, see `suggest` of `Controls`. */
  keys?: Record<string, string>;
}
type Values = { sound: number; music: number; muted: boolean; rumble: boolean; lang: string };

const share = (v: unknown, or: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? Math.round(v * 100) / 100 : or);

/**
 * What players set for themselves: how loud, whether it shakes, the language, and their own keys. It is kept for
 * the next visit and brought to the sounds and the `Controls`. The page of settings is a panel of your own made of ordinary buttons; this makes them work.
 *
 * In the panel, `data-set` names a setting. A slider or a tick box just works. A button with `data-by="1"` or `"-1"` goes a
 * step, one with `data-to="de"` chooses that, and one with neither turns on and off. Anything else shows the value, and has it
 * as `--at` from 0 to 1 for the styles. `data-ask="jump"` is a button that asks for another key for that action, with `data-on="pad"` for one of the
 * gamepad. `data-do` is `reset` or `close`. A row with `data-if` and a setting is hidden where
 * that setting is of no use, and anything with `data-if="pad"` while there is no gamepad.
 */
export class Settings<L extends string = never> {
  private v: Values;
  private usual: Values;
  private over: Host = {};
  private root: HTMLElement | null = null;
  private controls: Controls<any> | null = null;
  private waiting: HTMLElement | null = null;
  private from: HTMLElement | null = null;
  private offs: (() => void)[] = [];

  /**
   * `save` is the name under which it is kept; it must be this one's own, and never change. `sounds` and `music` are the
   * parts that each of the two volumes is for. `langs` are the languages of the game; the player begins with the first one of the browser that is among them,
   * else with the first here. `usual` is what everything is set to in the beginning. `change` runs after each change, also by a `host`.
   * `say` gives your own words for what the panel shows, such as "on" for true.
   */
  constructor(private save: string, private how: {
    sounds?: { level: number }[]; music?: { level: number }[]; langs?: readonly L[];
    usual?: { sound?: number; music?: number; rumble?: boolean };
    change?: (what: Setting) => void; say?: (what: Exclude<Setting, 'keys'>, value: number | boolean | string) => string | undefined;
  } = {}) {
    const was = kept(save), { usual = {} } = how;
    this.usual = { sound: share(usual.sound, 1), music: share(usual.music, 1), muted: false, rumble: usual.rumble !== false, lang: '' };
    this.v = {
      sound: share(was.sound, this.usual.sound), music: share(was.music, this.usual.music), muted: was.muted === true,
      rumble: typeof was.rumble === 'boolean' ? was.rumble : this.usual.rumble, lang: this.known(was.lang) ?? '',
    };
    this.bring();
  }

  /** How loud the player wants the sounds, 0 to 1. */
  get sound(): number { return this.v.sound; }
  set sound(v: number) { this.set('sound', share(v, this.v.sound)); }
  get music(): number { return this.v.music; }
  set music(v: number) { this.set('music', share(v, this.v.music)); }
  /** Silences both and leaves them where they are. */
  get muted(): boolean { return this.v.muted; }
  set muted(on: boolean) { this.set('muted', !!on); }
  get rumble(): boolean { return this.v.rumble; }
  set rumble(on: boolean) { this.set('rumble', !!on); }
  /** The language to use now. Where nobody has chosen, that of the browser. */
  get lang(): L {
    const { langs = [] } = this.how;
    return (this.known(this.over.lang) ?? this.known(this.v.lang) ?? this.wish() ?? langs[0] ?? '') as L;
  }
  set lang(l: L) { if (this.known(l) === l) this.set('lang', l); }

  /** What is loud in the end, 0 to 1, for sounds that you make yourself. An ear hears half as loud long before it is half as strong, so this falls faster than the number that is set. */
  loud(what: 'sound' | 'music'): number {
    const { over, v } = this;
    return v.muted || over.muted ? 0 : (v[what] * share(over.volume, 1)) ** 2;
  }
  /** Back to how it was in the beginning, with the keys. The language stays, or somebody could no longer read the page. */
  reset(): void {
    const { v } = this, was = { ...v };
    Object.assign(v, this.usual, { lang: v.lang });
    this.bring();
    keep(this.save, v);
    this.controls?.reset();
    for (const w of Object.keys(v) as (keyof Values)[]) if (v[w] !== was[w]) this.how.change?.(w);
    this.how.change?.('keys');
    this.show();
  }
  /** What the page around the game has set, now and whenever that changes. Each call stands for itself: what is left out is up to the player again. It is not kept. */
  host(over: Host): void {
    const was = { lang: this.lang, sound: this.loud('sound'), music: this.loud('music'), muted: !!this.over.muted, rumble: this.over.rumble, keys: JSON.stringify(this.over.keys ?? {}) };
    this.over = { ...over };
    this.bring();
    if (JSON.stringify(over.keys ?? {}) !== was.keys) { this.controls?.suggest(over.keys ?? {}); this.how.change?.('keys'); }
    if (this.lang !== was.lang) this.how.change?.('lang');
    if (!!over.muted !== was.muted) this.how.change?.('muted');
    for (const w of ['sound', 'music'] as const) if (this.loud(w) !== was[w]) this.how.change?.(w);
    if (over.rumble !== was.rumble) this.how.change?.('rumble');
    this.show();
  }

  // ---- the panel ----
  /** The panel while it is open, else null: the `front` of a `Shell`. */
  get front(): HTMLElement | null { return this.root && !this.root.hidden ? this.root : null; }
  /** Makes the panel work, and brings what is set to the `Controls`. Without a panel only the latter. */
  attach(panel: HTMLElement | null, controls?: Controls<any>): void {
    this.detach();
    this.root = panel;
    this.controls = controls ?? null;
    if (controls) {
      if (this.over.keys) controls.suggest(this.over.keys);
      this.offs.push(controls.on('change', () => this.show()));
    }
    this.bring();
    if (!panel) return;
    const on = (to: EventTarget, type: string, fn: (e: any) => void, capture = false) => { to.addEventListener(type, fn, capture); this.offs.push(() => to.removeEventListener(type, fn, capture)); };
    on(panel, 'click', (e: Event) => { const b = (e.target as Element).closest<HTMLElement>('button, [role="button"]'); if (b && panel.contains(b)) this.press(b); });
    on(panel, 'input', (e: Event) => this.typed(e.target as HTMLElement));
    for (const e of ['gamepadconnected', 'gamepaddisconnected']) on(window, e, () => this.show());
    // Whoever turns to something else does not want another key any more.
    on(window, 'pointerdown', () => { if (this.waiting) controls?.cancel(); }, true);
    this.show();
  }
  /** Lets go of the panel and the `Controls`, for a game that ends while its page stays open. */
  detach(): void { this.controls?.cancel(); for (const off of this.offs) off(); this.offs = []; this.root = this.controls = this.waiting = this.from = null; }
  /** Opens the panel. A round has to be paused before. */
  open(): void {
    const { root } = this;
    if (!root || !root.hidden) return;
    this.from = document.activeElement as HTMLElement | null;
    this.show();
    root.hidden = false;
    root.scrollTop = 0;
    if (this.controls && this.controls.device !== 'touch') new Menu(this.controls.pad, () => root).first(root)?.focus({ preventScroll: true });
  }
  /** Closes it, and the focus goes back to where it was. */
  close(): void {
    if (!this.front) return;
    this.controls?.cancel();
    this.root!.hidden = true;
    if (this.controls?.device !== 'touch' && this.from?.isConnected) this.from.focus({ preventScroll: true });
    this.from = null;
  }

  /** Writes into the panel what is set. It happens by itself; call it when you have put something new in there. */
  show(): void {
    const { root } = this;
    if (!root) return;
    for (const el of all(root, '[data-if]')) el.hidden = !this.useful(el.dataset.if!);
    for (const el of all(root, '[data-set]')) this.fill(el, el.dataset.set as keyof Values);
    for (const el of all(root, '[data-ask]')) {
      const wait = el === this.waiting;
      write(el, wait ? '…' : this.controls?.cap(el.dataset.ask!, el.dataset.on === 'pad' ? 'pad' : 'keys') || '–');
      el.toggleAttribute('data-waiting', wait);
    }
  }
  private fill(el: HTMLElement, what: keyof Values): void {
    if (!(what in this.v)) return;
    const now = what === 'lang' ? this.lang : this.v[what];
    if (el instanceof HTMLInputElement) {
      if (el.type === 'checkbox') el.checked = !!now;
      else {
        const [min, max] = [+el.min || 0, +el.max || 100], at = String(min + Number(now) * (max - min));
        // Where the finger is, it is not pushed about by its own rounding.
        if (document.activeElement !== el || Math.abs(+el.value - +at) > (+el.step || 1) / 2) el.value = at;
      }
    } else if (el instanceof HTMLSelectElement) {
      if (what === 'lang' && !el.options.length) for (const l of this.how.langs ?? []) el.add(new Option(this.say('lang', l), l));
      el.value = String(now);
    } else if (el.dataset.to !== undefined) {
      el.ariaPressed = String(el.dataset.to === String(now));
    } else if (el.dataset.by === undefined) {
      if (el.matches('button, [role="button"]')) el.ariaPressed = String(!!now); else write(el, this.say(what, now));
    }
    if (typeof now === 'number') el.style.setProperty('--at', String(now));
  }
  private say(what: keyof Values, now: number | boolean | string): string {
    const own = this.how.say?.(what, now);
    if (own !== undefined) return own;
    if (typeof now === 'number') return `${Math.round(now * 100)}%`;
    if (typeof now === 'boolean') return now ? '✓' : '–';
    // Every language by its own name, so that whoever landed in a strange one finds back.
    try { return new Intl.DisplayNames([now], { type: 'language' }).of(now) ?? now; } catch { return now; }
  }
  /** Whether it does anything here. */
  private useful(what: string): boolean {
    const { how, over, controls } = this, touch = controls?.device === 'touch';
    if (what === 'lang') return (how.langs?.length ?? 0) > 1 && !this.known(over.lang);
    if (what === 'sound' || what === 'music') return !over.muted;
    if (what === 'muted') return !over.muted;
    if (what === 'rumble') return over.rumble !== false && ((touch && 'vibrate' in navigator) || padded());
    if (what === 'keys') return !!controls && !touch;
    if (what === 'pad') return padded();
    return true;
  }

  private press(b: HTMLElement): void {
    const { set, by, to, ask, on } = b.dataset;
    if (b.dataset.do === 'reset') return this.reset();
    if (b.dataset.do === 'close') return this.close();
    if (ask !== undefined) return void this.ask(b, ask, on === 'pad' ? 'pad' : 'keys');
    if (set === 'muted' || set === 'rumble') return this.set(set, to === undefined ? !this.v[set] : to === 'true');
    if (set === 'lang') {
      const { langs = [] } = this.how, l = to ?? langs[(langs.indexOf(this.lang) + (Number(by) || 1) + langs.length) % langs.length];
      this.lang = l as L;
    }
    if (set === 'sound' || set === 'music') this.louder(set, to !== undefined ? Number(to) : this.v[set] + (Number(by) || 0) / 10);
  }
  private typed(el: HTMLElement): void {
    const what = el.dataset.set;
    if (el instanceof HTMLSelectElement) { if (what === 'lang') this.lang = el.value as L; return; }
    if (!(el instanceof HTMLInputElement)) return;
    if (el.type === 'checkbox') { if (what === 'muted' || what === 'rumble') this.set(what, el.checked); return; }
    const [min, max] = [+el.min || 0, +el.max || 100];
    if (what === 'sound' || what === 'music') this.louder(what, (+el.value - min) / (max - min));
  }
  /** By hand: whoever turns it up wants to hear something. */
  private louder(what: 'sound' | 'music', to: number): void {
    const v = share(Math.max(0, Math.min(1, to)), this.v[what]);
    if (v > this.v[what]) this.set('muted', false);
    this.set(what, v);
  }
  private async ask(b: HTMLElement, act: string, kind: 'keys' | 'pad'): Promise<void> {
    const { controls } = this;
    if (!controls) return;
    const asked = controls.ask(act, kind);
    this.waiting = b;
    this.show();
    const changed = await asked;
    // Another one may be waiting already.
    if (this.waiting === b && !controls.asking) this.waiting = null;
    this.show();
    if (changed) this.how.change?.('keys');
  }

  private set<K extends keyof Values>(what: K, to: Values[K]): void {
    const { v } = this, was = what === 'lang' ? this.lang : v[what];
    // A language is kept also when it was only that of the browser before.
    if (v[what] === to) return;
    v[what] = to;
    this.bring();
    keep(this.save, v);
    if ((what === 'lang' ? this.lang : to) !== was) this.how.change?.(what);
    this.show();
  }
  private bring(): void {
    for (const s of this.how.sounds ?? []) s.level = this.loud('sound');
    for (const m of this.how.music ?? []) m.level = this.loud('music');
    if (this.controls) this.controls.pad.still = !this.v.rumble || this.over.rumble === false;
  }
  private known(l: unknown): L | undefined {
    const { langs = [] } = this.how, want = String(l || '-').toLowerCase(), base = (s: string) => s.toLowerCase().split('-')[0];
    return langs.find((k) => k.toLowerCase() === want) ?? langs.find((k) => base(k) === base(want));
  }
  private wish(): L | undefined { for (const l of navigator.languages ?? []) { const k = this.known(l); if (k) return k; } return undefined; }
}

const all = (root: HTMLElement, what: string): HTMLElement[] => [...(root.matches(what) ? [root] : []), ...Array.from(root.querySelectorAll<HTMLElement>(what))];
const write = (el: HTMLElement, s: string): void => { if (el.textContent !== s) el.textContent = s; };
/** Whether there is a gamepad. A page may be forbidden to ask. */
const padded = (): boolean => { try { return Array.from(navigator.getGamepads?.() ?? []).some((p) => p?.connected); } catch { return false; } };
