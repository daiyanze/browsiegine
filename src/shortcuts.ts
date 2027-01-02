import type { Controls } from './controls';
import { Menu, WAYS } from './menu';
import { ORDER } from './pad';
import type { PadButton } from './pad';
import { pagerOf } from './pager';
import { ONE_OF, able, rowOf, several, step, turn, usable, writes } from './steps';
import { makeSure, unsure } from './sure';
import { tabsIn } from './tabs';
import { typed } from './typing';

/** What is wrong with a panel, for a test to find. */
export interface Trouble {
  /**
   * `twice`: two things for one key. `taken`: a key that moves the focus, agrees or goes back everywhere. `unknown`: no such key or button. `lost`: neither
   * the focus nor a shortcut gets there. `back`: no button that leads back. Only when asked for: `bare`, no shortcut, `far`, too many presses away, and `rows`, too many of them.
   */
  what: 'twice' | 'taken' | 'unknown' | 'lost' | 'back' | 'bare' | 'far' | 'rows';
  on: 'keys' | 'pad' | 'touch';
  /** The key or button that it is about. */
  code?: string;
  of: HTMLElement[];
  /** The same as a sentence. */
  text: string;
}
/** What else to look for: `bare` names what has no shortcut of its own, `far` what takes more presses than this to get to, where a shortcut is one, and `rows` a panel with more rows of buttons than this. */
export interface Also { bare?: boolean; far?: number; rows?: number }
type Kind = 'keys' | 'pad';

const HOT = '[data-hot], [data-hot-pad], [data-hot-act], [data-hot-less], [data-hot-pad-less]';
/** They press, move or go back in every panel, and never anything else. */
const FIXED = new Set(['Enter', 'NumpadEnter', 'Space', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'south', 'east', 'up', 'down', 'left', 'right']);
const HAND = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'blur'];
const list = (s: string | undefined): string[] => s?.split(/\s+/).filter(Boolean) ?? [];
const known = (code: string, kind: Kind): boolean => (kind === 'pad' ? ORDER.includes(code as PadButton) : /^(?!Key(?![A-Z]$))([A-Z][A-Za-z]+\d*|F\d+)$/.test(code));
const called = (el: HTMLElement): string => (el.id ? `#${el.id}` : `<${el.localName}> "${(el.ariaLabel || el.textContent || el.dataset.value || '').trim().replace(/\s+/g, ' ').slice(0, 30)}"`);

/**
 * Keys and gamepad buttons that press something in a panel at once, without going there first. They are written in the page, and only count
 * while their panel is open and they can be seen and pressed. A `Shell` makes one for its panels; without it, make one yourself.
 *
 * `data-hot="KeyR"` and `data-hot-pad="west"` on a button press it. On an element around several of which one is chosen, such as the box of a `Choice`,
 * they choose the next one, and on a slider they go a step; `data-hot-less` and `data-hot-pad-less` go the other way. The focus then stays where it is.
 * `data-hot-act="pause"` is for a button that does the same as an action of the `Controls`, and follows when the player chooses another key for that.
 *
 * On a button that does what cannot be undone, `data-sure="Press again"` asks for a second press, whatever it is pressed with; until then it has `data-asking`.
 *
 * `data-back` is the button that leads back, for a finger as well as for Escape and the back button of a gamepad. With `data-back="own"` its
 * own click does all of it, else `back` runs.
 *
 * What the keys are called on the device in use is written to `data-hint`, and `data-hint-less`, for the styles to show; on a touch screen it is not there. With
 * `data-hints` around them there are simple styles for that already. An element with `data-hint-of` gets it as its text instead: of the button it is in, or of the one with that id,
 * and with ` less` behind it the other way.
 */
export class Shortcuts {
  private root: HTMLElement | null = null;
  private offs: (() => void)[];
  /** The hints are out of date. */
  private old = false;
  /** Until when a button of the mouse or a finger is down. If the hints changed in the meantime, what is pressed could move away from under it. */
  private down = 0;
  private words = new MutationObserver(() => this.show());

  /**
   * `open` gives the panel that is open now, or null, as for a `Menu`. `back` leads back from there. Escape does so too, unless `escape` is false, for a
   * game that hears it itself; for the gamepad give `back` of this to the `Menu`. With that one as `menu`, the arrow keys and WASD
   * move its focus too, and Enter presses the element with `data-first` while nothing has the focus. `busy` says whether an action that is a command does anything now, for `check`.
   */
  constructor(private controls: Controls<any>, private how: { open: () => HTMLElement | null; back?: () => void; escape?: boolean; menu?: Menu; busy?: (act: string) => boolean }) {
    look();
    addEventListener('click', this.click);
    addEventListener('click', makeSure, true);
    addEventListener('keydown', this.key);
    for (const type of HAND) addEventListener(type, this.hand, true);
    this.offs = [
      controls.claim((code, pad) => this.press(code, pad ? 'pad' : 'keys')),
      controls.on('change', () => { this.old = true; }),
      controls.on('read', () => { if (how.open() !== this.root || (this.old && performance.now() >= this.down)) this.show(); }),
      () => { removeEventListener('click', this.click); removeEventListener('click', makeSure, true); removeEventListener('keydown', this.key); for (const type of HAND) removeEventListener(type, this.hand, true); },
      () => this.words.disconnect(),
    ];
  }

  /** The button that leads back from the panel that is open, if it has one. */
  get way(): HTMLElement | undefined { const root = this.how.open(); return root ? able(root).find((e) => 'back' in e.dataset) : undefined; }
  /** Goes back: presses that button, or runs `back` where there is none. */
  back(): void { const { way } = this; if (way) way.click(); else this.how.back?.(); }

  /** Writes the hints anew. It happens by itself; call it when the names of the keys have changed, as with another language. */
  show(): void {
    const root = this.how.open(), { controls } = this;
    this.old = false;
    if (root !== this.root) {
      this.words.disconnect();
      if (this.root) unsure(this.root);
      if (root) this.words.observe(root, { subtree: true, childList: true, attributeFilter: ['data-hot', 'data-hot-pad', 'data-hot-act', 'data-hot-less', 'data-hot-pad-less', 'data-back', 'data-hint-of', 'id'] });
      this.root = root;
    }
    if (!root) return;
    const { device } = controls, all = Array.from(root.querySelectorAll<HTMLElement>(`${HOT}, [data-back]`)), places = Array.from(root.querySelectorAll<HTMLElement>('[data-hint-of]'));
    const told = new Map<HTMLElement, string>();
    for (const el of all) for (const less of [false, true]) {
      const name = device === 'touch' ? '' : this.name(el, device, less), own = places.filter((p) => { const [id, side] = list(p.dataset.hintOf); return (side ?? (id === 'less' ? id : '')) === (less ? 'less' : '') && (id && id !== 'less' ? el.id === id : p.closest(`${HOT}, [data-back]`) === el); });
      for (const p of own) told.set(p, name);
      put(el, less ? 'data-hint-less' : 'data-hint', own.length ? '' : name);
      if (!less) { const code = this.codes(el, 'keys', false)[0]; put(el, 'aria-keyshortcuts', !code ? ('back' in el.dataset ? 'Escape' : '') : /^(Key|Digit)/.test(code) ? controls.name(code) : code); }
    }
    for (const p of places) { const s = told.get(p) ?? ''; if (p.textContent !== s) p.textContent = s; }
  }

  /**
   * Looks for what is wrong with the panel that is open, on all pages of its `Tabs`, for a test: open each panel in turn and expect nothing. The same key may be on two pages or
   * panels that are never seen together. The element with `data-first` needs no shortcut, as the button that agrees is for it. What is only clickable because a listener was added to it cannot be found.
   */
  check(also: Also = {}): Trouble[] {
    const root = this.how.open(), found = new Map<string, Trouble>();
    if (!root) return [];
    const look = (page = '') => { for (const t of this.look(root, also)) { const key = `${t.on} ${t.what} ${t.text}`; if (!found.has(key)) found.set(key, page ? { ...t, text: `${t.text}, on page ${page}` } : t); } }, tabs = tabsIn(root);
    look();
    for (const t of tabs) t.each((page) => { if (page !== t.now) look(page); });
    return [...found.values()];
  }
  private look(root: HTMLElement, { bare, far, rows }: Also): Trouble[] {
    const { controls } = this, out: Trouble[] = [], can = able(root), every = able(root, true), owners = this.owners(root), paged = can.some((e) => { const p = pagerOf(e); return !!p && root.contains(p.box); });
    const commands = controls.commands().filter(({ act }) => (/^page(Back|On|Fresh)$/.test(act) ? paged : this.how.busy?.(act) !== false));
    for (const on of ['keys', 'pad'] as const) {
      const say = (what: Trouble['what'], of: HTMLElement[], text: string, code?: string) => out.push({ what, on, of, text, ...(code && { code }) }), uses = new Map<string, HTMLElement[]>();
      for (const el of owners) for (const less of [false, true]) for (const code of this.codes(el, on, less)) {
        uses.set(code, [...(uses.get(code) ?? []), el]);
        if (!known(code, on)) say('unknown', [el], `${called(el)}: there is no ${on === 'pad' ? 'button' : 'key'} "${code}"${on === 'keys' ? ', it has to be a code such as KeyR' : ''}`, code);
        else if (FIXED.has(code) || (on === 'keys' && code in WAYS)) say('taken', [el], `${called(el)}: ${code} already moves, agrees or goes back`, code);
      }
      for (const [code, of] of uses) {
        if (of.length > 1) say('twice', of, `${code} is on ${of.map(called).join(' and ')}`, code);
        for (const c of commands) if ((c[on] as readonly string[]).includes(code) && of.some((el) => el.dataset.hotAct !== c.act)) say('twice', of, `${code} is on ${called(of[0]!)} and on the action "${c.act}"`, code);
      }
      const inside = (el: HTMLElement) => owners.some((o) => o !== el && o.contains(el) && el.matches(ONE_OF) && this.codes(o, on, false).length);
      const has = (el: HTMLElement) => this.codes(el, on, false).length > 0 || inside(el) || 'back' in el.dataset;
      const steps = new Menu(controls.pad, () => root).steps(root, on), how = on === 'pad' ? 'a gamepad' : 'the arrow keys';
      // Made to be clicked, but no button.
      const dead = Array.from(root.querySelectorAll<HTMLElement>('*')).filter((el) => (el.onclick || el.role === 'button') && !usable(el) && el.getClientRects().length > 0 && !el.matches('label, :disabled') && !el.closest('[inert]') && !every.some((c) => c.contains(el) || el.contains(c)) && !has(el));
      for (const el of [...can.filter((e) => !steps.has(e) && !has(e)), ...dead]) say('lost', [el], `${called(el)} cannot be reached with ${how}`);
      for (const el of can) {
        const n = steps.get(el);
        if (n === undefined) continue;
        if (bare && !has(el) && !('first' in el.dataset) && !('ask' in el.dataset)) say('bare', [el], `${called(el)} has no ${on === 'pad' ? 'button of the gamepad' : 'key'} of its own`);
        if (far !== undefined && !has(el) && n > far) say('far', [el], `${called(el)} is ${n} presses away with ${how}`);
      }
    }
    if (rows !== undefined) {
      let n = 0, end = -Infinity;
      for (const r of can.map((e) => (rowOf(e) ?? e).getBoundingClientRect()).sort((a, b) => a.top - b.top)) { if (r.top > end - 4) { n++; end = r.bottom; } else end = Math.min(end, r.bottom); }
      if (n > rows) out.push({ what: 'rows', on: 'keys', of: [root], text: `${called(root)} has ${n} rows of buttons` });
    }
    if (!this.way) out.push({ what: 'back', on: 'touch', of: [root], text: `${called(root)} has no button with data-back` });
    return out;
  }

  /** Stops listening, for a game that ends while its page stays open. */
  close(): void { for (const off of this.offs) off(); this.offs = []; }

  /** What has a shortcut and can be used now. */
  private owners(root: HTMLElement): HTMLElement[] {
    const can = able(root, true), set = new Set(can);
    return Array.from(root.querySelectorAll<HTMLElement>(HOT)).filter((el) => set.has(el) || several(el, can).length > 0 || ('row' in el.dataset && el.getClientRects().length > 0));
  }
  private codes(el: HTMLElement, kind: Kind, less: boolean): readonly string[] {
    const { hot, hotPad, hotLess, hotPadLess, hotAct } = el.dataset;
    const own = list(kind === 'pad' ? (less ? hotPadLess : hotPad) : less ? hotLess : hot);
    if (own.length || less || !hotAct) return own;
    return (kind === 'pad' ? this.controls.buttons(hotAct) : this.controls.keys(hotAct)).filter((c) => !FIXED.has(c) && !c.startsWith('Mouse'));
  }
  private name(el: HTMLElement, kind: Kind, less: boolean): string {
    const { controls } = this, code = this.codes(el, kind, less)[0];
    if (code) return FIXED.has(code) ? '' : kind === 'pad' ? controls.pad.cap(code as PadButton) : controls.name(code);
    return less || !('back' in el.dataset) ? '' : kind === 'pad' ? controls.pad.cap('no') : controls.name('Escape');
  }

  private press(code: string, kind: Kind): boolean {
    const root = this.how.open();
    if (!root) return false;
    if (code === 'Escape' && this.how.escape !== false && (this.how.back || this.way)) { this.back(); return true; }
    if (FIXED.has(code)) return false;
    for (const el of this.owners(root)) for (const less of [false, true]) {
      if (!this.codes(el, kind, less).includes(code)) continue;
      const { hot, hotPad, hotAct } = el.dataset;
      // The action does it by itself.
      if (hotAct && !(kind === 'pad' ? hotPad : hot) && this.controls.commands().some((c) => c.act === hotAct)) continue;
      this.use(el, less ? -1 : 1);
      return true;
    }
    return false;
  }
  private use(el: HTMLElement, by: number): void {
    if (turn(el, by)) return;
    if (!usable(el) || 'row' in el.dataset) return void step(el, by, true);
    // Whoever comes back from there finds the focus on it. What is only switched leaves it where it is, so that the button that begins is still next.
    if (this.controls.device !== 'touch' && !el.matches(`${ONE_OF}, input[type="checkbox"]`)) el.focus({ preventScroll: true });
    if (!writes(el)) el.click();
  }
  private key = (e: KeyboardEvent): void => {
    const { menu, open } = this.how, root = open(), code = e.code || e.key, enter = code === 'Enter' || code === 'NumpadEnter', at = e.composedPath()[0] as Element;
    if (!root || typed(e) || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    // Held, Enter presses again and again, which is not what is asked for.
    if (enter && e.repeat && at.closest?.('[data-sure]')) return e.preventDefault();
    if (!menu || e.defaultPrevented) return;
    if (menu.key(e)) e.preventDefault();
    else if (enter && !e.repeat && !root.contains(at) && !usable(at)) { const to = able(root).find((el) => 'first' in el.dataset); if (to) { e.preventDefault(); to.click(); } }
  };
  private hand = (e: Event): void => {
    // On a phone the click comes a little after the finger has gone. A mouse may be let go outside of the window.
    if (e.type === 'pointerdown') this.down = Infinity;
    else if (this.down === Infinity && (e.type !== 'pointermove' || !(e as PointerEvent).buttons)) this.down = performance.now() + 100;
  };
  private click = (e: Event): void => {
    const b = (e.composedPath()[0] as Element | undefined)?.closest?.<HTMLElement>('[data-back]');
    // Its own click may have led somewhere else already.
    if (b && !b.dataset.back && this.how.open()?.contains(b)) this.how.back?.();
  };
}

const put = (el: HTMLElement, name: string, value: string): void => { if (!value) el.removeAttribute(name); else if (el.getAttribute(name) !== value) el.setAttribute(name, value); };

/** In a layer, so that whatever the game writes wins. */
function look(): void {
  if (document.querySelector('style[data-syndroo-hints]')) return;
  const style = document.createElement('style');
  style.dataset.syndrooHints = '';
  style.textContent = `@layer syndroo{
:is([data-hints],[data-hints] *):is([data-hint],[data-hint-less])::after{content:attr(data-hint);display:inline-block;margin-inline-start:.5em;padding:0 .4em;border:1.5px solid;border-radius:.35em;font-size:.75em;line-height:1.5;opacity:.75}
:is([data-hints],[data-hints] *)[data-hint-less]::after{content:attr(data-hint-less) " / " attr(data-hint)}
}`;
  document.head.append(style);
}
