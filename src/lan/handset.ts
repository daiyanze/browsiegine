import type { Motion } from '../motion';
import { key, LanError, tidy, type Why } from './meet';
import { Peer, type Signal } from './peer';
import type { Phones, Report } from './remote';

export interface Handheld extends Pick<Phones, 'game' | 'version' | 'meet' | 'back'> {
  /** How the phone moves. Open it first, in a press. Without one, or when it stays closed, the phone only has its buttons. */
  motion?: Motion;
  /** What the screen calls this player. */
  name?: string;
}
interface Events {
  /** The screen is out of reach, and the phone tries to come back (false), or is back (true). If it cannot, `ended` follows. */
  link: (up: boolean) => void;
  said: (data: any) => void;
  /** The screen has sent this phone away or was closed, or it was not found again. */
  ended: (how: 'removed' | 'lost') => void;
}

/** So often a phone speaks up even if it lies still, in milliseconds. */
const BEAT = 100;
/** After this long without a word from the screen, which says something every half second, the phone looks for it by the code. */
const SILENT = 2500;
const round = (v: number) => Math.round(v * 1000) / 1000;
/** Whoever loads the page anew gets its place back. */
function secret(game: string): string {
  const name = `syndroo-handset/${game}`;
  try { const old = sessionStorage.getItem(name); if (old) return old; const k = key(); sessionStorage.setItem(name, k); return k; } catch { return key(); }
}

/**
 * This phone as the controller of a game on another screen, which has a `Remotes`. It sends how it is held and swung,
 * and which buttons are down, and keeps itself from falling asleep where the browser lets it. While it is locked or shows
 * something else, browsers tell it nothing of its sensors; the screen is told, and it goes on when it is back.
 */
export class Handset {
  /** Its place at the screen, 0 for the first phone. */
  id = 0;
  private peer: Peer | null = null;
  private line: { close(): void } | null = null;
  private key: string;
  private down = new Map<string, Set<unknown>>();
  private hits: Record<string, number> = {};
  private shakes = 0;
  private swing: Report['swing'] = null;
  private n = 0;
  private sent = 0;
  private heard = 0;
  /** The screen shows something else, and says little. */
  private quiet = false;
  private up = false;
  private seeking = false;
  private over = false;
  private timer: ReturnType<typeof setInterval>;
  private lock: { release(): Promise<void> } | null = null;
  private offs: (() => void)[] = [];
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { link: new Set(), said: new Set(), ended: new Set() };

  private constructor(private code: string, private about: Handheld) {
    this.key = secret(about.game);
    this.timer = setInterval(() => this.tick(), BEAT);
    const listen = (at: EventTarget, type: string, fn: () => void) => { at.addEventListener(type, fn); this.offs.push(() => at.removeEventListener(type, fn)); };
    listen(document, 'visibilitychange', () => this.looked());
    // After `Motion`, which was opened before, so that it knows already. One without a gyroscope only hears the other event.
    listen(window, 'deviceorientation', () => this.feel());
    listen(window, 'devicemotion', () => { if (performance.now() - this.sent > 20) this.feel(); });
    listen(window, 'pagehide', () => this.put({ k: 'away', on: true }));
  }
  /** Connects to the screen with this code. Throws a `LanError`. */
  static async join(code: string, about: Handheld): Promise<Handset> {
    if (typeof RTCPeerConnection === 'undefined') throw new LanError('unsupported');
    const c = tidy(code);
    if (!c) throw new LanError('unknown');
    const me = new Handset(c, about);
    try { await me.knock(); } catch (e) { me.finish(); throw e; }
    void me.wake();
    return me;
  }

  /** False while the screen is out of reach. */
  get linked(): boolean { return this.up; }
  on<K extends keyof Events>(what: K, fn: Events[K]): () => void { this.listeners[what].add(fn); return () => this.listeners[what].delete(fn); }
  private emit<K extends keyof Events>(what: K, ...args: Parameters<Events[K]>): void { for (const fn of [...this.listeners[what]]) (fn as (...a: unknown[]) => void)(...args); }

  /** Presses a button or lets it go. The names are the game's own. `by` is who does, for a button with several fingers on it. */
  press(button: string, on: boolean, by: unknown = 0): void {
    const who = this.down.get(button) ?? new Set();
    if (who.has(by) === on) return;
    if (on) { if (!who.size) this.hits[button] = (this.hits[button] ?? 0) + 1; who.add(by); } else who.delete(by);
    if (who.size) this.down.set(button, who); else this.down.delete(button);
    this.report();
  }
  /** Makes a button of everything inside `root` that has a name in `data-b`. It gets the class `on` while it is down. */
  buttons(root: HTMLElement): void {
    for (const el of root.querySelectorAll<HTMLElement>('[data-b]')) {
      const b = el.dataset.b!;
      const set = (on: boolean) => (e: Event) => {
        const { pointerId } = e as PointerEvent;
        if (on) { e.preventDefault(); try { el.setPointerCapture(pointerId); } catch { /* It is gone already. */ } }
        this.press(b, on, pointerId);
        el.classList.toggle('on', this.down.has(b));
      };
      const own: [string, (e: Event) => void][] = [['pointerdown', set(true)], ['pointerup', set(false)], ['pointercancel', set(false)], ['lostpointercapture', set(false)], ['contextmenu', (e) => e.preventDefault()]];
      el.style.touchAction = 'none';
      for (const [type, fn] of own) { el.addEventListener(type, fn); this.offs.push(() => el.removeEventListener(type, fn)); }
    }
  }
  /** Something of the game's own to the screen, which hears it with `said`. At most 16 KB. */
  say(data: unknown): void {
    if (JSON.stringify(data ?? null).length > 16384) throw new Error('too much for one message');
    this.put({ k: 'say', d: data });
  }
  /** Gives the place at the screen free. */
  leave(): void { if (this.over) return; this.put({ k: 'bye' }); this.finish(); }

  private put(note: unknown, fast = false): void { this.peer?.send(JSON.stringify(note), fast); }
  /** Sensors have said something. */
  private feel(): void {
    const { motion } = this.about;
    if (!motion?.live) return;
    const s = motion.swung();
    if (s) this.swing = [(this.swing?.[0] ?? 0) + 1, performance.now() - s.ago, round(s.x), round(s.y), Math.round(s.speed)];
    if (motion.shaken()) this.shakes++;
    this.report();
  }
  private report(): void {
    if (!this.up) return;
    const { motion } = this.about, now = (this.sent = performance.now()), tilt = motion?.tilt, point = motion?.point;
    const r: Report = { n: ++this.n, t: now, tilt: [round(tilt?.x ?? 0), round(tilt?.y ?? 0)], point: [round(point?.x ?? 0), round(point?.y ?? 0)], down: [...this.down.keys()], hits: this.hits, shakes: this.shakes, swing: this.swing };
    this.put({ k: 'is', ...r }, true);
  }

  private async knock(): Promise<void> {
    let refused!: (e: LanError) => void;
    const no = new Promise<never>((_, f) => { refused = f; });
    no.catch(() => {});
    let peer: Peer | null = null, first = true;
    const waiting: Signal[] = [];
    const line = await this.about.meet.join(this.code, {
      heard: (data) => { const m = (data ?? {}) as Signal & { no?: Why }; if (m.no) refused(new LanError(m.no)); else if (peer) void peer.take(m); else waiting.push(m); },
      lost: () => {},
    });
    this.line = line;
    try {
      if (this.over) throw new LanError('unknown');
      const { game, version, name } = this.about;
      const mine = (peer = new Peer((s) => { line.tell(first ? { ...s, game, version, name, key: this.key } : s); first = false; }));
      const hello = new Promise<void>((yes) => {
        mine.heard = (data) => {
          let m: any;
          try { m = JSON.parse(String(data)); } catch { return; }
          if (m?.k === 'hello') { this.id = Number(m.id); this.take(mine); yes(); } else if (this.peer === mine) this.note(m);
        };
      });
      for (const s of waiting) void mine.take(s);
      await mine.offer();
      await Promise.race([mine.ready, no]);
      await Promise.race([hello, no, new Promise<never>((_, f) => setTimeout(() => f(new LanError('unreachable')), 5000))]);
      if (this.over) throw new LanError('unknown');
    } catch (e) { if (peer) { if (this.peer === peer) this.peer = null; peer.close(); } throw e; }
    finally { line.close(); this.line = null; }
  }
  private take(peer: Peer): void {
    this.peer = peer;
    this.up = true;
    this.quiet = false;
    this.heard = performance.now();
    peer.lost = () => { if (this.peer === peer) void this.seek(); };
    this.report();
    this.looked();
  }
  private note(m: any): void {
    this.heard = performance.now();
    if (m?.k === 'ping') this.put({ k: 'pong', p: m.p, t: performance.now() }, true);
    else if (m?.k === 'away') this.quiet = !!m.on;
    else if (m?.k === 'say') this.emit('said', m.d);
    else if (m?.k === 'rumble') try { navigator.vibrate?.(Math.max(0, Math.min(5, Number(m.s) || 0)) * 1000); } catch { /* Then it does not. */ }
    else if (m?.k === 'bye') { this.finish(); this.emit('ended', 'removed'); }
  }

  /** Looks for the screen by the code until it is back, but not while nobody looks at the phone. */
  private async seek(): Promise<void> {
    if (this.seeking || this.over) return;
    this.seeking = true;
    this.up = false;
    const old = this.peer;
    this.peer = null;
    if (old) { old.lost = () => {}; old.close(); }
    this.emit('link', false);
    let left = (this.about.back ?? 60) * 1000;
    for (let wait = 200; !this.over; wait = Math.min(wait * 2, 4000)) {
      const from = performance.now();
      await new Promise((r) => setTimeout(r, wait));
      if (this.over) return;
      if (document.visibilityState === 'hidden') { wait = 200; continue; }
      try { await this.knock(); this.seeking = false; void this.wake(); this.emit('link', true); return; } catch (e) {
        if (this.over) return;
        const why = e instanceof LanError ? e.why : 'offline';
        left -= performance.now() - from;
        if (left > 0 && !['full', 'closed', 'game', 'version'].includes(why)) continue;
        this.finish();
        this.emit('ended', 'lost');
        return;
      }
    }
  }
  private tick(): void {
    const now = performance.now();
    if (!this.up || document.visibilityState === 'hidden') return;
    if (!this.quiet && now - this.heard > SILENT) { void this.seek(); return; }
    if (now - this.sent >= BEAT * 0.9) this.report();
  }
  private looked(): void {
    const away = document.visibilityState === 'hidden';
    // A finger that was down when the phone was locked does not tell when it goes up.
    if (away) this.down.clear();
    this.put({ k: 'away', on: away });
    if (away) return;
    // It heard nothing while it slept, and that is not the fault of the screen.
    this.heard = performance.now();
    if (this.up) this.report();
    void this.wake();
  }
  /** Keeps the phone from locking itself. Browsers take this away whenever the page is hidden. */
  private async wake(): Promise<void> {
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (this.over) { void lock.release(); return; }
      void this.lock?.release().catch(() => {});
      this.lock = lock;
    } catch { /* Then the player has to touch it now and then. */ }
  }
  private finish(): void {
    if (this.over) return;
    this.over = true;
    this.up = false;
    clearInterval(this.timer);
    for (const off of this.offs) off();
    this.line?.close();
    this.peer?.close();
    this.peer = null;
    void this.lock?.release().catch(() => {});
    this.lock = null;
  }
}
