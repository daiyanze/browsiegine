import { hyp } from './math';
import { stir } from './picture';

/** The buttons of a gamepad by where they are, because every maker prints something else on them. */
export type PadButton = 'south' | 'east' | 'west' | 'north' | 'l1' | 'r1' | 'l2' | 'r2' | 'view' | 'menu' | 'l3' | 'r3' | 'up' | 'down' | 'left' | 'right';
export type PadKind = 'xbox' | 'playstation' | 'switch';
/** What has a name on the screen: the buttons, both sticks and the cross. */
export type PadCap = PadButton | 'lstick' | 'rstick' | 'cross';

/** In the order of the browser's standard mapping. */
export const ORDER: PadButton[] = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'view', 'menu', 'l3', 'r3', 'up', 'down', 'left', 'right'];
const CAPS: Record<PadKind, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', '⧉', '☰', 'LS', 'RS'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'],
  switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS'],
};
const REST: Record<string, string> = { up: '↑', down: '↓', left: '←', right: '→', lstick: 'Ⓛ', rstick: 'Ⓡ', cross: '✚' };

/**
 * Whether the buttons are where they should be. Chrome on Android puts those of every gamepad in the standard order, but
 * says so of a few models only and leaves the mapping of the others empty, like those built into handhelds.
 */
const known = (p: Gamepad): boolean => p.mapping === 'standard' || (!p.mapping && /Android/.test(navigator.userAgent) && p.buttons.length >= 16 && p.axes.length >= 4);

/** A stick that nobody touches is seldom quite in the middle, and one pushed all the way seldom quite at the edge. */
const DEAD = 0.18;
const FULL = 0.94;
const NONE: (Gamepad | null)[] = [];

/**
 * A gamepad as the actions its buttons stand for, next to `Keys`, `Thumbs` or `Input`, with none
 * of which it has anything to do. A browser only tells how a gamepad is now, so call `read` once
 * for every picture, before the steps. Presses are kept until `flush`, also when a picture has no step.
 */
export class Pad<A extends string = never> {
  /** Both sticks, each with a length from 0 to 1. Down is positive. */
  left = { x: 0, y: 0 };
  right = { x: 0, y: 0 };
  /** Whose names are on the buttons. */
  kind: PadKind = 'xbox';
  /** Whether the gamepad is what the player used last, and not the keyboard, the mouse or a finger. */
  active = false;
  /** The player wants nothing to shake. */
  still = false;
  private index = -1;
  private values = new Map<PadButton, number>();
  /** Everything that is down, and what went down since the last `read`. */
  private there = new Set<PadButton>();
  private fresh = new Set<PadButton>();
  /** Taken with `take` and not yet let go. */
  private eaten = new Set<PadButton>();
  /** Pressed while the game listened. */
  private held = new Set<PadButton>();
  private tapped = new Set<A>();
  private offs: (() => void)[] = [];

  /**
   * `map` goes from buttons to actions. They only count while `on` says so, and one that was
   * already down then has to be let go first. `change` runs when `active` or `kind` has changed,
   * with true if the gamepad in use has gone. Where there is an `Input`, make this before its `attach`.
   */
  constructor(private map: Partial<Record<PadButton, A>>, private on: () => boolean, private change: (lost: boolean) => void = () => {}) {
    const other = (type: string, counts: (e: Event) => boolean = () => true) => {
      const fn = (e: Event) => { if (this.active && counts(e)) this.use(false); };
      const how = { capture: true, passive: true };
      addEventListener(type, fn, how);
      this.offs.push(() => removeEventListener(type, fn, how));
    };
    for (const type of ['keydown', 'pointerdown', 'touchstart', 'wheel']) other(type);
    // A mouse on a shaky table is not being used.
    other('pointermove', (e) => Math.hypot((e as PointerEvent).movementX, (e as PointerEvent).movementY) > 3);
  }
  private use(on: boolean, lost = false): void {
    if (this.active === on) return;
    this.active = on;
    this.change(lost);
  }

  /** Looks at the gamepad. Call once for every picture. */
  read(): void {
    this.fresh.clear();
    // Of several, the one that is being used.
    let busy: Gamepad | null = null, own: Gamepad | null = null;
    const places = this.places();
    for (let i = 0; i < places.length; i++) {
      const p = places[i];
      // Those the browser does not know have their buttons anywhere.
      if (!p || !p.connected || !known(p)) continue;
      if (p.index === this.index) own ??= p; else if (!busy && p.buttons.some((b) => b.pressed)) busy = p;
    }
    const pad = busy ?? own;
    if (!pad) {
      // Without a gamepad, which is most of the time, there is nothing to do and nothing to make anew.
      if (this.index < 0) return;
      const lost = this.active;
      this.index = -1;
      this.rest();
      if (lost) this.use(false, true);
      return;
    }
    if (pad.index !== this.index) { this.index = pad.index; this.rest(); }
    const kind = kindOf(pad.id), other = kind !== this.kind;
    this.kind = kind;
    this.left = stick(pad.axes[0], pad.axes[1]);
    this.right = stick(pad.axes[2], pad.axes[3]);
    for (let i = 0; i < ORDER.length; i++) {
      const b = ORDER[i], at = pad.buttons[i], v = at ? Math.max(at.value, +at.pressed) : 0, was = this.there.has(b);
      this.values.set(b, v);
      // A trigger is let go further out than it is pressed, so that it does not flutter in between.
      if (v > (was ? 0.2 : 0.35)) {
        if (was) continue;
        this.there.add(b);
        this.fresh.add(b);
        const a = this.map[b];
        if (a !== undefined && this.on()) { this.held.add(b); this.tapped.add(a); }
      } else { this.there.delete(b); this.held.delete(b); this.eaten.delete(b); }
    }
    if (this.fresh.size || hyp(this.left.x, this.left.y) > 0.5 || hyp(this.right.x, this.right.y) > 0.5) stir();
    if (!this.active && (this.fresh.size || hyp(this.left.x, this.left.y) > 0.5 || hyp(this.right.x, this.right.y) > 0.5)) this.use(true);
    else if (other && this.active) this.change(false);
  }
  /** Every place for a gamepad, most of them empty. Pages may forbid it, and one that is out of sight is not being played. */
  private places(): ArrayLike<Gamepad | null> {
    if (document.hidden || !navigator.getGamepads) return NONE;
    try { return navigator.getGamepads(); } catch { return NONE; }
  }
  private rest(): void {
    this.left = { x: 0, y: 0 };
    this.right = { x: 0, y: 0 };
    this.values.clear(); this.there.clear(); this.held.clear(); this.eaten.clear();
  }

  down(a: A): boolean {
    if (this.tapped.has(a)) return true;
    for (const b of this.held) if (this.map[b] === a) return true;
    return false;
  }
  /** Only true in the step after it was pressed, for what a held button must not repeat. */
  hit(a: A): boolean { return this.tapped.has(a); }
  /** Whether this very button went down since the last `read`, whatever `on` says. For commands such as pause. */
  pressed(b: PadButton): boolean { return this.fresh.has(b); }
  /** How far a button is pulled, 0 to 1. Only the lower shoulder buttons know anything in between. */
  pull(b: PadButton): number { return this.eaten.has(b) ? 0 : this.values.get(b) ?? 0; }
  /** The buttons that went down since the last `read`, or only this one of them. Until they are let go nobody else hears of them, such as a `Menu`. */
  take(only?: PadButton): PadButton[] { const all = [...this.fresh].filter((b) => !only || b === only); for (const b of all) { this.fresh.delete(b); this.eaten.add(b); } return all; }
  /** Shakes the gamepad, 0 to 1 strong, for so many seconds. Not every gamepad and browser can. */
  rumble(strength: number, seconds: number): void {
    if (this.still) return;
    const pad = Array.from(this.places()).find((p) => p?.index === this.index && p.connected && known(p)), k = Math.max(0, Math.min(1, strength));
    try { pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: seconds * 1000, strongMagnitude: k, weakMagnitude: k })?.catch(() => {}); } catch { /* Then it does not. */ }
  }
  /** Call after every step has read what it needs. */
  flush(): void { this.tapped.clear(); }
  /** Whatever is still down has to be let go before it counts again. */
  clear(): void { this.held.clear(); this.tapped.clear(); }

  /** The buttons that agree and go back, where the maker's own games have them. */
  get yes(): PadButton { return this.kind === 'switch' ? 'east' : 'south'; }
  get no(): PadButton { return this.kind === 'switch' ? 'south' : 'east'; }

  /** What is printed on a button of this gamepad. */
  cap(b: PadCap | 'yes' | 'no'): string {
    const k = b === 'yes' ? this.yes : b === 'no' ? this.no : b;
    return REST[k] ?? CAPS[this.kind][ORDER.indexOf(k as PadButton)] ?? '';
  }
  /** Puts these names into a text such as "{south} to jump". Other braces stay as they are. */
  fill(text: string): string { return text.replace(/\{(\w+)\}/g, (all, b) => this.cap(b as PadCap) || all); }
  /** Writes the name into every element that asks for one with `data-cap="south"`. Call it in `change`. */
  caps(root: ParentNode = document): void {
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-cap]'))) { const s = this.cap(el.dataset.cap as PadCap); if (el.textContent !== s) el.textContent = s; }
  }

  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { for (const off of this.offs) off(); this.offs = []; this.rest(); this.clear(); this.active = false; }
}

/** Without the middle, where nobody pushes, and with a length of at most 1. */
export function stick(x = 0, y = 0): { x: number; y: number } {
  const d = hyp(x, y);
  if (!(d > DEAD)) return { x: 0, y: 0 };
  const k = Math.min(1, (d - DEAD) / (FULL - DEAD)) / d;
  return { x: x * k, y: y * k };
}

/** By maker, or by name where the browser leaves the maker out. */
function kindOf(id: string): PadKind {
  if (/054c|playstation|dualsense|dualshock|^wireless controller/i.test(id)) return 'playstation';
  if (/057e|nintendo|switch|joy-?con|^pro controller/i.test(id)) return 'switch';
  return 'xbox';
}
