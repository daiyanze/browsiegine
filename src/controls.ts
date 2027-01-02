import { Gestures } from './gestures';
import { keep, kept } from './kept';
import { ORDER, Pad, stick } from './pad';
import type { PadButton } from './pad';
import { writes } from './steps';
import { Swipe } from './swipe';
import type { Thumbs } from './thumbs';
import { FIELD, typed, whenTyping } from './typing';

/** What the player used last. The mouse counts as the keyboard. */
export type Device = 'keys' | 'touch' | 'pad';
/** The four actions that every game has unasked, for `move`. */
export type Side = 'up' | 'down' | 'left' | 'right';
/** What a single finger can do besides swiping: a tap, two quick ones, or lying still. */
export type Touching = 'tap' | 'double' | 'hold';
/**
 * What an action is bound to. `keys` are key codes, or `Mouse0`, `Mouse1` and `Mouse2` for the left, middle and
 * right mouse button. On a touch screen it is the button with the name of the action in `data-b`, or with
 * `swipe` a finger that goes that way, or with `touch` one that taps, taps twice or is held; a held one is down until it is let go. With `run` it is
 * a command such as pause: it runs with each press, also while the game does not listen, and is never down.
 */
export interface Bound { keys?: string[]; pad?: PadButton[]; swipe?: Side; touch?: Touching; run?: () => void }
type Point = { x: number; y: number };

const SIDES: Record<Side, { keys: string[]; pad: PadButton[] }> = {
  up: { keys: ['KeyW', 'ArrowUp'], pad: ['up'] },
  down: { keys: ['KeyS', 'ArrowDown'], pad: ['down'] },
  left: { keys: ['KeyA', 'ArrowLeft'], pad: ['left'] },
  right: { keys: ['KeyD', 'ArrowRight'], pad: ['right'] },
};
const NAMES: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/' };
const ARROWS: Record<Side, string> = { up: '↑', down: '↓', left: '←', right: '→' };
const MOUSE = /^Mouse\d$/;
/** The remote control of a television may leave the code out. */
const codeOf = (e: KeyboardEvent): string => e.code || e.key;
const longest = (all: (Point | null | undefined)[]): Point => {
  let best = { x: 0, y: 0 }, most = 0;
  for (const p of all) { const d = p ? Math.hypot(p.x, p.y) : 0; if (d > most) { most = d; best = { x: p!.x / Math.max(1, d), y: p!.y / Math.max(1, d) }; } }
  return best;
};

/**
 * Every way to play at once: a game names its actions, and keyboard, mouse, touch and gamepad all lead to
 * them. It knows which of these the player uses, what to call the buttons in the hints, and lets players
 * choose their own. It puts `Pad` and a `Thumbs` to work and stands in for `Keys`; each of them can still be used alone.
 *
 * Call `read` once for every picture, before the steps, and `flush` after each step. Where there is
 * an `Input` or a `Typing`, make the `Typing` first, then this, and then call `attach`.
 */
export class Controls<A extends string> {
  /** Where the player wants to go, from keys, cross, stick or thumb, with a length from 0 to 1. Down is positive. */
  move: Point = { x: 0, y: 0 };
  /** The same for the right stick, or a right thumb beside the buttons. */
  aim: Point = { x: 0, y: 0 };
  /** The gamepad, for a `Menu` and for all that only a gamepad has. This reads and flushes it. */
  readonly pad: Pad<any>;
  /** Whether the next press is the player's choice for an action, see `ask`. */
  get asking(): boolean { return !!this.asked; }

  private acts = new Map<string, { keys: string[]; pad: PadButton[]; run?: () => void }>();
  private usual = new Map<string, { keys: string[]; pad: PadButton[] }>();
  /** The same as the game wrote it, without what was suggested. */
  private given = new Map<string, { keys: string[]; pad: PadButton[] }>();
  /** The actions whose buttons the player has chosen. */
  private own = new Set<string>();
  private keyed = new Map<string, string>();
  private padded: Partial<Record<PadButton, string>> = {};
  /** The commands of the gamepad, which it must not take for actions. */
  private runs = new Map<PadButton, () => void>();
  /** Keys that were pressed while the game listened, the later ones last. */
  private held = new Set<string>();
  private tapped = new Set<string>();
  /** Touch buttons that are down, and those of them that count. */
  private under = new Set<string>();
  private touched = new Set<string>();
  /** The action of each way that a finger can swipe. */
  private swipes = new Map<Side, string>();
  /** The same for what else a finger does, and that itself. */
  private fingers = new Map<Touching, string>();
  private hand: Gestures | null = null;
  /** Where a stick or thumb is pushed to, as if these were buttons. */
  private pushed = new Set<Side>();
  private nudged = new Set<string>();
  private listened = false;
  private seen: 'keys' | 'touch';
  private asked: { act: string; kind?: 'keys' | 'pad'; done: (changed: boolean) => void } | null = null;
  /** A key that was an answer must not press a button of the page when it comes up. */
  private muted = '';
  private layout: { get(code: string): string | undefined } | null = null;
  private listeners = { change: new Set<() => void>(), read: new Set<() => void>() };
  private claims = new Set<(code: string, pad: boolean) => boolean>();
  private offs: (() => void)[] = [];

  /**
   * `acts` are the actions of the game with what they are bound to. `up`, `down`, `left` and `right` are there
   * already, on WASD, the arrows and the cross, except for what another action asks for; name them to change them, or give `{}` for none.
   *
   * Actions only count while `on` says so, and what is held is let go when it stops. `change` runs when the
   * hints on the screen may be out of date, with true if the gamepad in use has gone. `save` is the
   * name under which the choices of the player are kept. `names` are your own words for keys in the hints, by their code, and for `tap`, `double` and `hold`. `more` are other sources for `move` and `aim`, such as
   * the stick of an `Input` or how a phone is tilted, each with a length from 0 to 1, or null. Its `acts` gives the
   * actions that something else holds down or has pressed since the last time, such as the buttons of a `Remote`.
   *
   * `swipe` is the element over which a finger may swipe, tap or be held. A way that no action asks for is then `up`, `down`, `left` or `right`, for one step.
   */
  constructor(acts: Record<A, Bound>, private how: { on: () => boolean; swipe?: HTMLElement; thumbs?: Thumbs<any>; change?: (lost: boolean) => void; save?: string; names?: Record<string, string>; more?: { move?: () => Point | null; aim?: () => Point | null; acts?: () => Iterable<string> } }) {
    const given = Object.entries(acts) as [string, Bound][];
    const all = (kind: 'keys' | 'pad') => new Set<string>(given.flatMap(([, b]) => b[kind] ?? []));
    const keys = all('keys'), pad = all('pad');
    for (const [a, b] of given) this.acts.set(a, { keys: [...(b.keys ?? [])], pad: [...(b.pad ?? [])], run: b.run });
    for (const w of Object.keys(SIDES) as Side[]) if (!this.acts.has(w)) this.acts.set(w, { keys: SIDES[w].keys.filter((k) => !keys.has(k)), pad: SIDES[w].pad.filter((k) => !pad.has(k)) });
    for (const [a, b] of this.acts) for (const m of [this.usual, this.given]) m.set(a, { keys: [...b.keys], pad: [...b.pad] });
    for (const w of Object.keys(SIDES) as Side[]) this.swipes.set(w, given.find(([, b]) => b.swipe === w)?.[0] ?? w);
    for (const [a, b] of given) if (b.touch) this.fingers.set(b.touch, a);
    if (how.save) this.load(kept(how.save));
    this.index();

    if (how.swipe) { const s = new Swipe(how.swipe, { swipe: (w) => this.swiped(w) }); this.offs.push(() => s.close()); this.feel(); }
    this.seen = matchMedia('(hover: none) and (pointer: coarse)').matches ? 'touch' : 'keys';
    this.listen();
    // Made after listening, so that `seen` is right by the time the gamepad says it is not in use.
    this.pad = new Pad<any>(this.padded, how.on, (lost) => this.tell(lost));
    this.offs.push(whenTyping(() => this.clear()));
    // What is printed on the keys, where the browser knows.
    try { (navigator as any).keyboard?.getLayoutMap?.().then((m: any) => { this.layout = m; if (this.offs.length) this.tell(false); }, () => {}); } catch { /* Then as on an American one. */ }
  }

  private listen(): void {
    const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, passive = true) => {
      const opts = { capture: true, passive };
      addEventListener(type, fn, opts);
      this.offs.push(() => removeEventListener(type, fn, opts));
    };
    const field = (e: Event) => !!(e.composedPath()[0] as Element | undefined)?.matches?.(FIELD);
    on('keydown', (e) => {
      if (typed(e)) return;
      const code = codeOf(e);
      if (this.asked) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.repeat) return;
        this.muted = code;
        if (code === 'Escape' || this.asked.kind !== 'pad') this.answer(code === 'Escape' ? null : code, 'keys');
        return;
      }
      const el = e.composedPath()[0] as Element | undefined;
      if (this.claims.size && !e.repeat && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey && !writes(el)) {
        this.use('keys');
        if (this.claimed(code, false)) return e.preventDefault();
      }
      if (field(e) && !this.how.on()) return;
      this.use('keys');
      this.press(code, e);
    }, false);
    on('keyup', (e) => {
      const code = codeOf(e);
      this.held.delete(code);
      if (this.muted === code) { this.muted = ''; e.preventDefault(); }
    }, false);
    // A button that somebody clicks on is not meant for the game. After a touch, browsers make up a mouse.
    const page = (e: Event) => !!(e.composedPath()[0] as Element | undefined)?.closest?.(`button, a[href], summary, label, ${FIELD}`);
    on('mousedown', (e) => { if (this.seen === 'keys' && !page(e) && !this.asked) this.press(`Mouse${e.button}`, e); }, false);
    on('mouseup', (e) => { this.held.delete(`Mouse${e.button}`); });
    on('contextmenu', (e) => { if (this.how.on() && this.keyed.has('Mouse2') && !page(e)) e.preventDefault(); }, false);
    on('pointerdown', (e) => this.use(e.pointerType === 'mouse' ? 'keys' : 'touch'));
    on('pointermove', (e) => { if (e.pointerType === 'mouse' && Math.hypot(e.movementX, e.movementY) > 3) this.use('keys'); });
    on('touchstart', () => this.use('touch'));
    on('wheel', () => this.use('keys'));
    // Of a key that comes up in another window nobody hears.
    on('blur', () => this.held.clear());
  }
  private press(code: string, e: KeyboardEvent | MouseEvent): void {
    const a = this.keyed.get(code);
    if (a === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    const { run } = this.acts.get(a)!, on = this.how.on();
    // The page keeps its own keys and clicks while the game does not listen.
    if (on) e.preventDefault();
    if ((e as KeyboardEvent).repeat) return;
    if (run) return run();
    if (!on) return;
    this.held.delete(code);
    this.held.add(code);
    this.tapped.add(a);
  }
  /** Listens for what the actions ask of a finger. A mouse has keys of its own. */
  private feel(): void {
    const { fingers } = this, el = this.how.swipe;
    if (!el || !fingers.size) return;
    if (this.hand) { this.hand.close(); this.offs.splice(this.offs.indexOf(this.unhand), 1); }
    const fn = (w: Touching) => (fingers.has(w) ? () => this.fire(fingers.get(w)!) : undefined);
    // That it is held is asked in `read`, so that it is down for as long.
    this.hand = new Gestures(el, { on: () => this.seen === 'touch', tap: fn('tap'), double: fn('double'), hold: fingers.has('hold') ? () => {} : undefined });
    this.offs.push(this.unhand);
  }
  private unhand = (): void => this.hand?.close();
  private swiped(w: Side): void { this.fire(this.swipes.get(w)!); }
  private fire(a: string): void {
    const run = this.acts.get(a)?.run;
    if (run) run();
    else if (this.how.on()) this.tapped.add(a);
  }
  private use(d: 'keys' | 'touch'): void {
    if (this.seen === d) return;
    this.seen = d;
    // While it is in use, the gamepad hears of this as well and tells.
    if (!this.pad?.active) this.tell(false);
  }

  private tell(lost: boolean): void { this.how.change?.(lost); for (const fn of [...this.listeners.change]) fn(); }
  /** For parts beside the game: `change` is called whenever the hints may be out of date, `read` in each `read`, when the gamepad has been looked at. Returns what stops it again. */
  on(what: 'change' | 'read', fn: () => void): () => void { this.listeners[what].add(fn); return () => this.listeners[what].delete(fn); }

  /** For panels in front of the game, such as `Shortcuts`: `fn` hears of each key and each button of the gamepad before all actions, and when it gives true nobody else does. Returns what stops it again. */
  claim(fn: (code: string, pad: boolean) => boolean): () => void { this.claims.add(fn); return () => this.claims.delete(fn); }
  private claimed(code: string, pad: boolean): boolean { for (const fn of [...this.claims]) if (fn(code, pad)) return true; return false; }

  /** Whether actions count now, as `on` says. */
  get listening(): boolean { return this.how.on(); }
  /** What the player used last, for which hints to show. */
  get device(): Device { return this.pad.active ? 'pad' : this.seen; }

  /** Looks at everything. Call once for every picture, before the steps. */
  read(): void {
    const { pad } = this, { thumbs, more } = this.how;
    pad.read();
    if (this.asked) { const b = pad.take()[0]; if (b) this.asked.kind !== 'keys' ? this.answer(b, 'pad') : b === pad.no && this.cancel(); }
    else {
      if (this.claims.size) for (const b of ORDER) if (pad.pressed(b) && this.claimed(b, true)) pad.take(b);
      for (const [b, run] of [...this.runs]) if (pad.pressed(b)) run();
    }
    for (const fn of [...this.listeners.read]) fn();

    const buttons = new Set<string>([...(thumbs?.take() ?? []), ...(more?.acts?.() ?? [])]);
    if (this.hand?.holding) buttons.add(this.fingers.get('hold')!);
    for (const b of buttons) {
      if (this.under.has(b)) continue;
      const act = this.acts.get(b);
      if (act?.run) act.run();
      else if (act && this.how.on()) { this.touched.add(b); this.tapped.add(b); }
    }
    for (const b of this.touched) if (!buttons.has(b)) this.touched.delete(b);
    this.under = buttons;

    // Asked again, because a command may just have stopped the game.
    const on = this.how.on();
    if (!on && this.listened) this.clear();
    this.listened = on;
    if (!on) { this.move = { x: 0, y: 0 }; this.aim = { x: 0, y: 0 }; return; }
    const thumb = (p: { dx: number; dy: number } | null | undefined) => (p ? stick(p.dx / thumbs!.reach, p.dy / thumbs!.reach) : null);
    const push = longest([pad.left, thumb(thumbs?.pulled), more?.move?.()]);
    this.aim = longest([pad.right, thumb(thumbs?.aimed), more?.aim?.()]);
    for (const [w, v] of [['up', -push.y], ['down', push.y], ['left', -push.x], ['right', push.x]] as [Side, number][]) {
      if (v < (this.pushed.has(w) ? 0.4 : 0.55)) this.pushed.delete(w);
      else if (!this.pushed.has(w)) { this.pushed.add(w); if (!this.acts.get(w)!.run) this.nudged.add(w); }
    }
    this.move = longest([push, { x: this.axis('left', 'right'), y: this.axis('up', 'down') }]);
  }

  /** True while it is held, and in the step after a press that was shorter than that. */
  down(a: A | Side): boolean { return this.hit(a) || this.holds(a) || this.pushed.has(a as Side); }
  /** Only true in the step after it was pressed, for what must not repeat while it is held. */
  hit(a: A | Side): boolean { return this.tapped.has(a) || this.nudged.has(a) || this.pad.hit(a); }
  /** Call after every step has read what it needs. */
  flush(): void { this.tapped.clear(); this.nudged.clear(); this.pad.flush(); }
  /** Lets go of everything. What is still down has to be pressed anew. */
  clear(): void {
    this.held.clear(); this.tapped.clear(); this.touched.clear(); this.pushed.clear(); this.nudged.clear();
    this.pad.clear(); this.how.thumbs?.clear();
    this.move = { x: 0, y: 0 }; this.aim = { x: 0, y: 0 };
  }

  /** What to call the button of an action in a hint, on the device in use or on another one. On a touch screen an arrow for a swipe, else '', as the buttons there say it themselves, and where there is none. */
  cap(a: A | Side | 'move', device: Device = this.device): string {
    if (device === 'touch') { for (const [w, act] of this.how.swipe ? this.swipes : []) if (act === a && w !== a) return ARROWS[w]; for (const [t, act] of this.fingers) if (act === a) return this.how.names?.[t] ?? ''; return ''; }
    if (a === 'move') return device === 'pad' ? this.pad.cap('lstick') : (['up', 'left', 'down', 'right'] as Side[]).map((w) => this.cap(w, device)).filter(Boolean).join(' ');
    const b = this.acts.get(a);
    if (device === 'pad') return b?.pad[0] ? this.pad.cap(b.pad[0]) : '';
    return b?.keys[0] ? this.name(b.keys[0]) : '';
  }
  /** All keys an action has now, as codes such as `KeyA`, the one in the hints first. The others that the game gave are gone once the player has chosen a key. */
  keys(a: A | Side): readonly string[] { return [...(this.acts.get(a)?.keys ?? [])]; }
  /** The same for the gamepad. */
  buttons(a: A | Side): readonly PadButton[] { return [...(this.acts.get(a)?.pad ?? [])]; }
  /** The actions with `run`, which also count while the game does not listen, and what they are on now. */
  commands(): { act: string; keys: readonly string[]; pad: readonly PadButton[] }[] { return [...this.acts].filter(([, b]) => b.run).map(([act, { keys, pad }]) => ({ act, keys: [...keys], pad: [...pad] })); }
  /** Puts these names into a text such as "{jump} to jump". Other braces stay as they are. */
  fill(text: string): string { return text.replace(/\{(\w+)\}/g, (all, a) => (a === 'move' || this.acts.has(a) ? this.cap(a) : all)); }
  /** Writes the name into every element that asks for one with `data-act="jump"`, and those of the gamepad with `data-cap`. Call it in `change`. */
  caps(root: ParentNode = document): void {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-act]'))) { const s = this.cap(el.dataset.act as A); if (el.textContent !== s) el.textContent = s; }
    this.pad.caps(root);
  }
  /** What to call a key or a button of the mouse, by its code. */
  name(code: string): string {
    const said = this.how.names?.[code];
    if (said !== undefined) return said;
    if (MOUSE.test(code)) return ['LMB', 'MMB', 'RMB'][+code[5]!] ?? code;
    const own = this.layout?.get(code);
    if (own?.trim()) return own.toUpperCase();
    return NAMES[code] ?? code.replace(/^(Key|Digit)(?=.$)/, '').replace(/^Numpad(?=.)/, 'Num ').replace(/(Left|Right)$/, '');
  }

  /**
   * The next key or button that is pressed becomes the one for this action, for a page of settings. An action
   * that had it before gets the old one of this action. Gives true when it was changed, and false after Escape,
   * `cancel` or another `ask`. Keep calling `read`, or no gamepad can answer. Mouse buttons stay as they are.
   * With `kind` only keys or only the gamepad may answer.
   */
  ask(a: A | Side, kind?: 'keys' | 'pad'): Promise<boolean> {
    this.cancel();
    return new Promise((done) => { this.asked = { act: a, kind, done }; });
  }
  cancel(): void { this.answer(null, 'keys'); }
  private answer(code: string | null, kind: 'keys' | 'pad'): void {
    const { asked } = this;
    if (!asked) return;
    this.asked = null;
    if (code) this.bind(asked.act, kind, code);
    asked.done(!!code);
  }
  private bind(act: string, kind: 'keys' | 'pad', code: string): void {
    const mine = this.acts.get(act)! as { keys: string[]; pad: string[] }, old = mine[kind].find((c) => !MOUSE.test(c));
    for (const [a, b] of this.acts as Map<string, { keys: string[]; pad: string[] }>) {
      const i = b[kind].indexOf(code);
      if (a === act || i < 0) continue;
      b[kind].splice(i, 1, ...(old && old !== code ? [old] : []));
      this.own.add(a);
    }
    mine[kind] = [code, ...mine[kind].filter((c) => MOUSE.test(c))];
    this.own.add(act);
    this.renew();
  }
  /** One more action for a part beside the game, such as a `Guide`. What another action has already it does not get. Players can choose another button for it like for the others. */
  add(act: string, b: Bound): void {
    if (b.swipe && this.swipes.get(b.swipe) === b.swipe) this.swipes.set(b.swipe, act);
    if (b.touch && !this.fingers.has(b.touch)) { this.fingers.set(b.touch, act); this.feel(); }
    if (this.acts.has(act)) this.acts.get(act)!.run = b.run;
    else {
      const free = (from: Map<string, { keys: string[]; pad: PadButton[] }>) => { const all = [...from.values()]; return { keys: (b.keys ?? []).filter((k) => !all.some((o) => o.keys.includes(k))), pad: (b.pad ?? []).filter((k) => !all.some((o) => o.pad.includes(k))) }; };
      const [now, usual, given] = [this.acts, this.usual, this.given].map(free);
      this.acts.set(act, { ...now!, run: b.run });
      this.usual.set(act, usual!);
      this.given.set(act, given!);
      const was = this.how.save ? kept(this.how.save)[act] : undefined;
      if (was) this.load({ [act]: was });
    }
    this.index();
  }
  /**
   * Keys to begin with instead of the game's own, by action, such as those that a player has set for many games
   * at once. What the player chose in this game goes before them, and `reset` leads back to them. An action that had
   * such a key gets one that is free now, and one that has no key here gets none.
   */
  suggest(keys: Partial<Record<A | Side, string>>): void {
    const mine = Object.fromEntries([...this.own].map((a) => [a, { ...this.acts.get(a)! }]));
    for (const [a, b] of this.given) this.usual.set(a, { keys: [...b.keys], pad: [...b.pad] });
    for (const [a, code] of Object.entries(keys) as [string, unknown][]) {
      const at = this.usual.get(a)?.keys;
      if (!at || typeof code !== 'string' || !code || at.includes(code)) continue;
      const i = at.findIndex((c) => !MOUSE.test(c)), old = at[i];
      // An action that this game does without stays without.
      if (!old) continue;
      for (const { keys: k } of this.usual.values()) { const j = k.indexOf(code); if (j >= 0) k.splice(j, 1, old); }
      at.splice(i, 1, code);
    }
    this.again();
    this.load(mine, true);
    this.renew(false);
  }
  /** Back to how the game had it. */
  reset(): void {
    this.again();
    this.renew();
  }
  private again(): void {
    for (const [a, b] of this.usual) Object.assign(this.acts.get(a)!, { keys: [...b.keys], pad: [...b.pad] });
    this.own.clear();
  }
  private renew(save = true): void {
    if (save && this.how.save) keep(this.how.save, Object.fromEntries([...this.own].map((a) => { const { keys, pad } = this.acts.get(a)!; return [a, { keys, pad }]; })));
    this.index();
    this.clear();
    this.tell(false);
  }
  /** What is kept may be from an older version of the game: actions may have come and gone since. */
  private load(old: Record<string, unknown>, refill = false): void {
    for (const [a, v] of Object.entries(old)) {
      const act = this.acts.get(a), { keys, pad } = (v ?? {}) as Record<string, unknown>;
      if (!act || !Array.isArray(keys) || !Array.isArray(pad)) continue;
      act.keys = keys.filter((k) => typeof k === 'string');
      act.pad = pad.filter((b) => ORDER.includes(b));
      this.own.add(a);
    }
    // What the player has chosen goes before what a new action would like.
    for (const kind of ['keys', 'pad'] as const) {
      const taken = new Set<string>([...this.own].flatMap((a) => this.acts.get(a)![kind]));
      const bare: string[][] = [];
      for (const [a, b] of this.acts as Map<string, { keys: string[]; pad: string[] }>) {
        const real = (all: string[]) => all.some((c) => !MOUSE.test(c)), had = real(b[kind]);
        if (this.own.has(a)) continue;
        b[kind] = b[kind].filter((c) => !taken.has(c));
        if (had && !real(b[kind])) bare.push(b[kind]);
      }
      if (!refill) continue;
      // One that is left with nothing gets what somebody else gave up.
      const used = new Set<string>([...this.acts.values()].flatMap((b) => b[kind] as string[]));
      const free = [...this.usual.values()].flatMap((b) => b[kind] as string[]).filter((c) => !used.has(c) && !MOUSE.test(c));
      for (const b of bare) { const c = free.shift(); if (c) b.unshift(c); }
    }
  }
  private index(): void {
    this.keyed.clear();
    this.runs.clear();
    for (const b of ORDER) delete this.padded[b];
    for (const [a, b] of this.acts) { for (const k of b.keys) this.keyed.set(k, a); for (const k of b.pad) if (b.run) this.runs.set(k, b.run); else this.padded[k] = a; }
  }

  /** Shakes the gamepad, or the phone if it is played by touch: 0 to 1 strong, for so many seconds. Many devices cannot, iPhones among them. */
  rumble(strength: number, seconds: number): void {
    if (this.device === 'pad') this.pad.rumble(strength, seconds);
    else if (this.device === 'touch' && strength > 0 && !this.pad.still) try { navigator.vibrate?.(seconds * 1000); } catch { /* Then it does not. */ }
  }

  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { this.cancel(); for (const off of this.offs) off(); this.offs = []; this.listeners.change.clear(); this.listeners.read.clear(); this.claims.clear(); this.clear(); this.pad.close(); }

  private holds(a: string): boolean {
    if (this.touched.has(a) || this.pad.down(a)) return true;
    for (const c of this.held) if (this.keyed.get(c) === a) return true;
    return false;
  }
  /** Of two opposite keys the one pressed last counts. */
  private axis(less: Side, more: Side): number {
    let v = 0;
    if (this.touched.has(less) || this.pad.down(less)) v--;
    if (this.touched.has(more) || this.pad.down(more)) v++;
    if (v) return v;
    for (const c of this.held) { const a = this.keyed.get(c); if (a === less) v = -1; else if (a === more) v = 1; }
    return v || +this.tapped.has(more) - +this.tapped.has(less);
  }
}
