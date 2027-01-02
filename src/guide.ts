import type { Controls, Device } from './controls';
import { Menu } from './menu';
import type { PadButton } from './pad';
import type { Shell } from './shell';

/** One line of the page. Where it has nothing to show for the device in use, it is left out. */
export interface GuideRow {
  /** What it does, such as "jump". */
  what: string;
  /** The actions whose buttons it shows, which the player can change right there. `move` stands for all four ways. */
  acts?: string | readonly string[];
  /**
   * What to show in front of them or instead, for what is not a button of `Controls`: "Mouse", "Left thumb", or `{rstick}` with the names of
   * `Pad`. On a touch screen without this, it is what stands on the touch buttons of these actions.
   */
  says?: string;
}
/** What the page itself says. */
export interface GuideWords {
  title: string; close: string; reset: string;
  /** Above the buttons that can be changed, and while one of them waits for the new one. */
  change: string; press: string;
  /** The line for the button that opens this page. */
  open: string;
}
const WORDS: GuideWords = { title: 'Controls', close: 'Done', reset: 'Reset', change: 'Click a key to change it', press: 'Press the new one. Escape keeps the old one', open: 'open this page' };
type AnyShell = Pick<Shell<any, any>, 'controls' | 'now' | 'front' | 'pause' | 'resume'>;

/**
 * The page that tells players which button does what, the same in every game. It lists what the game names, with
 * the buttons as they are now, for the device in use, and players change them right there. Another device, another key or
 * another language, and it is up to date.
 *
 * It opens with O on the keyboard, also in the middle of a round, with the upper button of a gamepad on the title and the pause page, and
 * with every button of the page that has `data-guide-open`. Its key stands behind the name there, or in the hint of a shortcut with `data-hot-act="guide"`. The same buttons, or going back, close it.
 *
 * It makes its own panel, `[data-guide]`, with styles that any style of the game wins over; `--guide-back`, `--guide-ink`, `--guide-key`,
 * `--guide-on` and `--guide-size` are its colours and the size of its letters.
 */
export class Guide {
  /** The panel while it is open, else null: a `front` for a `Shell`. */
  get front(): HTMLElement | null { return this.root.hidden ? null : this.root; }

  private root = document.createElement('section');
  private head = document.createElement('h2');
  private hint = document.createElement('p');
  private list = document.createElement('div');
  private again = document.createElement('button');
  private end = document.createElement('button');
  private done = label('');
  private controls: Controls<any> | null = null;
  private shell: AnyShell | null = null;
  private waiting = '';
  private from: HTMLElement | null = null;
  private goOn: (() => void) | void = undefined;
  private offs: (() => void)[] = [];

  /**
   * `rows` gives the lines, in their order, for a device. `words` are your own instead of the English ones. Both are asked again each time, so they may follow the language.
   *
   * `key` opens it instead of O, by its code. `when` says whether it may open now. `stop` runs before it opens and gives what goes on after
   * it was closed; with a `Shell` that is its pause, and nothing has to be written. `change` runs when the player has changed a button.
   * `resetKey` and `resetPad` are shortcuts for the button that puts everything back, see `Shortcuts`.
   */
  constructor(private how: { rows: (device: Device) => readonly GuideRow[]; words?: () => Partial<GuideWords>; key?: string; resetKey?: string; resetPad?: PadButton; when?: () => boolean; stop?: () => (() => void) | void; change?: () => void }) {
    const { root, head, hint, list, again, end } = this, foot = document.createElement('div');
    root.dataset.guide = '';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    hint.setAttribute('role', 'status');
    hint.dataset.guideHint = '';
    list.dataset.guideRows = '';
    foot.dataset.guideFoot = '';
    again.type = end.type = 'button';
    end.dataset.first = '';
    end.dataset.back = 'own';
    if (how.resetKey) again.dataset.hot = how.resetKey;
    if (how.resetPad) again.dataset.hotPad = how.resetPad;
    again.onclick = () => { this.controls?.cancel(); this.controls?.reset(); this.how.change?.(); };
    end.onclick = () => this.close();
    list.onclick = (e) => { const act = (e.target as Element).closest<HTMLElement>('[data-ask]')?.dataset.ask; if (act) void this.ask(act); };
    end.append(this.done);
    foot.append(again, end);
    root.append(head, hint, list, foot);
  }

  /** Puts the page to work, with a `Shell` or with `Controls` alone. */
  attach(to: AnyShell | Controls<any>): void {
    this.detach();
    this.shell = 'controls' in to ? to : null;
    const controls = (this.controls = 'controls' in to ? to.controls : to);
    look();
    document.body.append(this.root);
    controls.add('guide', { keys: [this.how.key ?? 'KeyO'], run: () => this.turn() });
    const on = (type: 'click' | 'pointerdown', fn: (e: Event) => void) => { addEventListener(type, fn, true); this.offs.push(() => removeEventListener(type, fn, true)); };
    on('click', (e) => { if ((e.composedPath()[0] as Element | undefined)?.closest?.('[data-guide-open]')) this.open(); });
    // Whoever turns to something else does not want another key any more.
    on('pointerdown', () => { if (this.waiting) controls.cancel(); });
    this.offs.push(
      controls.on('change', () => this.show()),
      // In a round and on a screen of the game's own this button is not ours.
      controls.on('read', () => { if (!controls.listening && controls.pad.pressed('north') && (this.front || !this.shell || ['title', 'paused'].includes(this.shell.now))) this.turn(); }),
    );
    this.show();
  }
  /** Takes the page away, for a game that ends while its page stays open. */
  detach(): void {
    this.controls?.cancel();
    for (const off of this.offs) off();
    this.offs = [];
    this.root.hidden = true;
    this.root.remove();
    this.controls = this.shell = this.from = null;
    this.goOn = undefined;
  }

  /** Opens it, and a round stops. */
  open(): void {
    const { controls, shell, root } = this;
    if (!controls || this.front || shell?.front || this.how.when?.() === false) return;
    this.from = document.activeElement as HTMLElement | null;
    if (this.how.stop) this.goOn = this.how.stop();
    else if (shell) { const was = shell.now; shell.pause(); this.goOn = shell.now === was ? undefined : () => shell.resume(); }
    root.hidden = false;
    this.show();
    root.scrollTop = 0;
    controls.clear();
    if (controls.device !== 'touch') new Menu(controls.pad, () => root).first(root)?.focus({ preventScroll: true });
  }
  /** Closes it, and goes on where the player was. False when it was not open. */
  close(): boolean {
    if (!this.front) return false;
    const { controls, from, goOn } = this;
    controls!.cancel();
    this.root.hidden = true;
    this.from = null;
    this.goOn = undefined;
    if (goOn) goOn();
    else if (controls!.device !== 'touch' && from?.isConnected) from.focus({ preventScroll: true });
    return true;
  }
  private turn(): void { if (!this.close()) this.open(); }

  /** Writes everything anew. It happens by itself when the device or a button changes; call it when the language or your rows do. */
  show(): void {
    const { controls, root, list } = this;
    if (!controls) return;
    const { device } = controls, t = { ...WORDS, ...this.how.words?.() }, opens = this.names('guide', device);
    for (const b of document.querySelectorAll<HTMLElement>('[data-guide-open]')) {
      // With the hint of a shortcut it is not said twice.
      const hot = b.dataset.hotAct === 'guide';
      if (hot) b.dataset.hotPad ??= 'north';
      write(b, opens && !hot ? `${t.title} (${opens})` : t.title);
    }
    if (root.hidden) return;
    root.setAttribute('aria-label', t.title);
    write(this.head, t.title);
    write(this.again, t.reset);
    write(this.done, t.close);
    const had = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.ask : undefined;
    const lines = this.how.rows(device).map((r) => this.line(r, device));
    if (opens) lines.push(this.row([device === 'pad' && controls.cap('pause', 'pad'), opens].filter((s) => !!s).map((s) => cap(s as string)), t.open));
    list.replaceChildren(...lines.filter((l) => l !== null));
    const able = !!list.querySelector('[data-ask]');
    this.again.hidden = !able;
    this.hint.hidden = !able;
    write(this.hint, this.waiting ? t.press : t.change);
    if (had) Array.from(list.querySelectorAll<HTMLElement>('[data-ask]')).find((b) => b.dataset.ask === had)?.focus({ preventScroll: true });
  }
  private line({ what, acts = [], says }: GuideRow, device: Device): HTMLElement | null {
    const controls = this.controls!, all = (typeof acts === 'string' ? [acts] : [...acts]);
    const keys: HTMLElement[] = says ? [cap(device === 'pad' ? controls.pad.fill(says) : says)] : [];
    if (device === 'touch') {
      if (!says) for (const a of all) { const s = printed(a) || controls.cap(a, 'touch'); if (s) keys.push(cap(s)); }
    } else for (const a of all) {
      if (a === 'move' && device === 'pad') keys.push(cap(controls.cap('move', 'pad')));
      else for (const one of a === 'move' ? ['up', 'left', 'down', 'right'].filter((w) => controls.keys(w).length) : [a]) keys.push(this.button(one, what, device));
    }
    return keys.length ? this.row(keys, what) : null;
  }
  private row(keys: HTMLElement[], what: string): HTMLElement {
    const row = document.createElement('div'), box = document.createElement('span'), text = document.createElement('span');
    row.dataset.guideRow = '';
    box.append(...keys);
    text.textContent = what;
    row.append(box, text);
    return row;
  }
  private button(act: string, what: string, device: Device): HTMLElement {
    const b = document.createElement('button'), name = this.names(act, device) || '–', waits = this.waiting === act;
    b.type = 'button';
    b.dataset.ask = act;
    b.append(label(waits ? '…' : name));
    b.setAttribute('aria-label', `${what}: ${name}`);
    b.toggleAttribute('data-waiting', waits);
    return b;
  }
  /** The first key and all buttons of the mouse, which stay whatever the player chooses. */
  private names(act: string, device: Device): string {
    const controls = this.controls!;
    if (device === 'touch') return '';
    if (device === 'pad') return act === 'guide' ? controls.pad.cap('north') : controls.cap(act, 'pad');
    const all = controls.keys(act), mouse = all.filter((c) => c.startsWith('Mouse')), key = all.find((c) => !mouse.includes(c));
    return [...(key ? [key] : []), ...mouse].map((c) => controls.name(c)).join(' / ');
  }
  private async ask(act: string): Promise<void> {
    const controls = this.controls!, asked = controls.ask(act, controls.device === 'pad' ? 'pad' : 'keys');
    this.waiting = act;
    // Safari gives a button no focus when it is clicked, and the place in the list would be lost.
    Array.from(this.list.querySelectorAll<HTMLElement>('[data-ask]')).find((b) => b.dataset.ask === act)?.focus({ preventScroll: true });
    this.show();
    const changed = await asked;
    // Another one may be waiting already.
    if (!controls.asking) this.waiting = '';
    this.show();
    if (changed) this.how.change?.();
  }
}

const write = (el: HTMLElement, s: string): void => { if (el.textContent !== s) el.textContent = s; };
/** In an element of its own, so that its colour stays readable where a game writes that of all buttons. */
const label = (s: string): HTMLElement => { const e = document.createElement('span'); e.textContent = s; return e; };
const cap = (s: string): HTMLElement => { const k = document.createElement('kbd'); k.textContent = s; return k; };
/** What stands on the touch button of an action. */
const printed = (act: string): string => { for (const b of document.querySelectorAll<HTMLElement>('[data-b]')) if (b.dataset.b === act) { const s = b.ariaLabel || b.textContent!.trim(); if (s) return s; } return ''; };

/** In a layer, so that whatever the game writes wins. */
function look(): void {
  if (document.querySelector('style[data-syndroo-guide]')) return;
  const style = document.createElement('style');
  style.dataset.syndrooGuide = '';
  style.textContent = `[data-guide][hidden],[data-guide] [hidden]{display:none!important}
@layer syndroo{
[data-guide]{position:fixed;inset:0;z-index:80;box-sizing:border-box;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;display:grid;align-content:safe center;justify-items:center;gap:10px;padding:calc(14px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) 0 calc(16px + env(safe-area-inset-left,0px));scroll-padding-block:16px 80px;background:var(--guide-back,#151b2e);color:var(--guide-ink,#fff);font-size:var(--guide-size,15px);line-height:1.35}
[data-guide] :is(h2,p){margin:0;text-align:center}
[data-guide] h2{font-size:1.6em;line-height:1.2}
[data-guide-hint]{opacity:.75}
[data-guide-rows]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:6px 28px;width:min(1040px,100%)}
[data-guide-rows]:not(:has(>:nth-child(6))){grid-template-columns:auto;width:auto;max-width:100%}
[data-guide-row]{display:grid;grid-template-columns:minmax(96px,auto) 1fr;gap:12px;align-items:center;text-align:left}
[data-guide-row]>:first-child{display:flex;flex-wrap:wrap;gap:4px;max-width:220px}
[data-guide] :is(kbd,button){box-sizing:border-box;display:inline-grid;place-items:center;min-width:40px;min-height:34px;padding:2px 9px;border:0;border-radius:8px;font:inherit;font-weight:700;background:var(--guide-key,#ffffff26);color:inherit}
[data-guide] kbd{background:none;box-shadow:inset 0 0 0 1.5px var(--guide-key,#ffffff40)}
[data-guide] button{cursor:pointer}
[data-guide] button:hover{filter:brightness(1.3)}
[data-guide] button[data-waiting],[data-guide-foot]>:last-child{background:var(--guide-on,#ffd23d)}
[data-guide] button[data-waiting]>span,[data-guide-foot]>:last-child>span{color:#12172a}
[data-guide] button:focus-visible,[data-device=pad] [data-guide] button:focus{outline:3px solid var(--guide-ink,#fff);outline-offset:2px}
[data-guide-foot]{position:sticky;bottom:0;display:flex;justify-content:center;gap:12px;width:100%;padding:8px 0 calc(12px + env(safe-area-inset-bottom,0px));background:var(--guide-back,#151b2e)}
[data-guide-foot] button{min-width:110px;min-height:44px}
@media(max-height:500px){[data-guide]{gap:6px}[data-guide] h2{font-size:1.25em}[data-guide] [data-guide-rows]{gap:4px 24px}}
}`;
  document.head.prepend(style);
}
