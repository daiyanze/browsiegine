import type { Swing } from '../motion';
import { stir } from '../picture';
import { key, LanError, type Meet, type Why } from './meet';
import { Peer, type Signal } from './peer';

/** What the screen and its phones agree on. */
export interface Phones {
  /** A phone must have opened the same version of the same game. */
  game: string;
  version: string | number;
  meet: Meet;
  /** How many phones can be connected, 4 unless said otherwise. */
  most?: number;
  /** For how many seconds the place of a phone is kept that is locked or out of reach, 60 unless said otherwise. */
  back?: number;
}
interface Events {
  /** A phone is there for the first time. */
  come: (remote: Remote) => void;
  /** One has left, or stayed away for too long. */
  gone: (remote: Remote) => void;
  /** One went `away` or is back. */
  away: (remote: Remote) => void;
  said: (remote: Remote, data: any) => void;
  /** A phone tried to connect and could not. `blocked` is for the player at the screen to put right. */
  missed: (why: Why) => void;
  /** The service that phones find the screen with is gone (false) or back (true). Phones that are in stay in. */
  door: (open: boolean) => void;
}

/** What a phone says about itself, many times a second. What happened is counted, so that it does no harm when one of these gets lost. @internal */
export interface Report {
  /** Which one it is, and when it was sent by the clock of the phone. */
  n: number; t: number;
  tilt: [number, number]; point: [number, number];
  /** What is held down, and how often each button was pressed. */
  down: string[]; hits: Record<string, number>;
  shakes: number;
  /** The number of the last swing, when it was, its way and its speed. */
  swing: [n: number, t: number, x: number, y: number, speed: number] | null;
}

/** A phone says something ten times a second at least. After this long without a word it is out of reach. */
const SILENT = 1000;
/** Rounds of the clock that are remembered. The quickest of them tells the most. */
const ROUNDS = 16;
const BIG = 16384;
const num = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-most, Math.min(most, v)) : 0);
const pair = (v: unknown, most: number): { x: number; y: number } => ({ x: num((v as unknown[])?.[0], most), y: num((v as unknown[])?.[1], most) });
export const clean = (name: unknown): string => Array.from(String(name ?? '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim()).slice(0, 16).join('');

/**
 * A phone in the hand of somebody who looks at this screen, read like a gamepad: `tilt` is its stick, `down` and `hit` are its
 * buttons, and `swung` is what no gamepad has. Call `flush` after every step. For a game with `Controls`
 * and one player, give them `more: { move: () => remote.tilt, acts: () => remote.take() }` instead.
 */
export class Remote {
  /** As in `Motion`: how far the phone leans, as a stick with a length from 0 to 1. */
  tilt = { x: 0, y: 0 };
  /** As in `Motion`: where its upper edge points, in degrees from `level`. */
  point = { x: 0, y: 0 };
  /** The phone is locked, shows something else or is out of reach. Nothing is held down then. Its place is kept for a while. */
  away = false;
  /** There and back, in milliseconds. */
  ping = 0;
  private held = new Set<string>();
  private tapped = new Set<string>();
  private shook = false;
  private swing: { x: number; y: number; speed: number; t: number } | null = null;
  private last: Report | null = null;
  /** How far the clock of the phone is ahead of ours, by the rounds it was measured in. */
  private rounds: { took: number; ahead: number }[] = [];
  private peer: Peer | null = null;
  /** @internal */ heard = 0;
  /** Since when it is away. @internal */
  since = 0;
  /** The phone said itself that it shows something else. @internal */
  hidden = false;

  /** @internal */ constructor(
    /** 0 for the first phone. A place that has become free goes to the next one. */
    readonly id: number,
    /** What the phone calls its player. It may be empty. */
    public name: string,
    /** @internal */ readonly key: string,
  ) {}

  /** True while it is held, and in the step after a press that was shorter than that. */
  down(button: string): boolean { return this.held.has(button) || this.tapped.has(button); }
  /** Only true in the step after it was pressed. */
  hit(button: string): boolean { return this.tapped.has(button); }
  /** Call after every step has read what it needs. */
  flush(): void { this.tapped.clear(); }
  /** The buttons that are down, or were since the last time. For `Controls`, in place of the three above. */
  take(): Set<string> { const all = new Set([...this.held, ...this.tapped]); this.tapped.clear(); return all; }
  /** The last swing since the last time, or null. Its `ago` has the way from the phone to here in it. */
  swung(): Swing | null {
    const s = this.swing;
    this.swing = null;
    return s && { x: s.x, y: s.y, speed: s.speed, ago: Math.max(0, Math.min(1000, performance.now() - s.t)) };
  }
  /** Whether it was shaken since the last time. */
  shaken(): boolean { const s = this.shook; this.shook = false; return s; }

  /** Shakes the phone, for so many seconds. iPhones cannot, so let it hear a sound as well, with `say`. */
  rumble(seconds: number): void { this.send({ k: 'rumble', s: seconds }); }
  /** Something of the game's own, such as the score. The phone hears it with `said`. At most 16 KB. */
  say(data: unknown): void {
    if (JSON.stringify(data ?? null).length > BIG) throw new Error('too much for one message');
    this.send({ k: 'say', d: data });
  }

  /** @internal */ send(note: unknown, fast = false): void { this.peer?.send(JSON.stringify(note), fast); }
  /** The phone is connected, for the first time or again. What it did before does not count. @internal */
  meet(peer: Peer | null): void {
    const old = this.peer;
    this.peer = peer;
    if (old) { old.lost = old.heard = () => {}; old.close(); }
    this.last = null;
    this.rounds = [];
    this.hidden = false;
    this.heard = performance.now();
  }
  /** @internal */ has(peer: Peer): boolean { return this.peer === peer; }
  /** @internal */ rest(): void {
    this.held.clear(); this.tapped.clear();
    this.tilt = { x: 0, y: 0 };
  }
  /** @internal */ timed(sent: number, there: number): void {
    const now = performance.now(), took = now - sent;
    if (!(took >= 0) || took > 5000) return;
    this.rounds.push({ took, ahead: there - (sent + took / 2) });
    if (this.rounds.length > ROUNDS) this.rounds.shift();
    this.ping = Math.round(took);
  }
  /** @internal */ report(r: Report): void {
    const now = performance.now(), was = this.last;
    if (!Number.isFinite(r.n) || !Number.isFinite(r.t) || (was && r.n <= was.n)) return;
    // Phones can send anything.
    const hits: Record<string, number> = Object.create(null);
    for (const [b, n] of Object.entries(r.hits ?? {}).slice(0, 32)) if (Number.isFinite(n)) hits[b.slice(0, 32)] = n;
    const down = Array.isArray(r.down) ? r.down.slice(0, 32).map((b) => String(b).slice(0, 32)) : [];
    const swing = Array.isArray(r.swing) && r.swing.every(Number.isFinite) ? r.swing : null;
    this.last = { ...r, hits, swing };
    this.tilt = pair(r.tilt, 1);
    this.point = pair(r.point, 180);
    this.held = new Set(down);
    // The first one only says where the counting begins.
    if (!was) return;
    for (const b in hits) if (hits[b] > (was.hits[b] ?? 0)) { this.tapped.add(b); stir(); }
    if (down.length) stir();
    if (num(r.shakes, 1e9) > num(was.shakes, 1e9)) { this.shook = true; stir(); }
    if (swing && swing[0] !== was.swing?.[0]) {
      stir();
      const [, t, x, y, speed] = swing;
      const best = this.rounds.reduce<{ took: number; ahead: number } | null>((a, b) => (a && a.took <= b.took ? a : b), null);
      this.swing = { x: num(x, 1), y: num(y, 1), speed: num(speed, 1e4), t: best ? t - best.ahead : now - (r.t - t) };
    }
  }
}

const place = (game: string) => `syndroo-remotes/${game}`;
/** The code and its key, so that phones find back after the page of the screen was loaded anew. */
function kept(game: string): { code: string; key: string } | null {
  try { const k = JSON.parse(sessionStorage.getItem(place(game)) ?? 'null'); return typeof k?.code === 'string' && typeof k.key === 'string' ? k : null; } catch { return null; }
}
function keep(game: string, k: { code: string; key: string } | null): void {
  try { if (k) sessionStorage.setItem(place(game), JSON.stringify(k)); else sessionStorage.removeItem(place(game)); } catch { /* Then they have to type the new code. */ }
}

/**
 * The phones that play on this screen. Each opens the page of the game and makes a `Handset` with the `code`. They are
 * no players of a `Room`: they take no seat in it and never become its host. A screen can be in a room and
 * have phones at the same time, under two codes.
 */
export class Remotes {
  /** What a phone needs to come in. Show it with `qr`, inside a link to the page. */
  code = '';
  private list: Remote[] = [];
  /** Places that are promised to phones which are just connecting. */
  private coming = new Map<string, number>();
  private line: { close(): void } | null = null;
  private key: string;
  private shut = false;
  private over = false;
  private timer: ReturnType<typeof setInterval>;
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { come: new Set(), gone: new Set(), away: new Set(), said: new Set(), missed: new Set(), door: new Set() };

  private constructor(private about: Phones) {
    const old = kept(about.game);
    this.code = old?.code ?? '';
    this.key = old?.key ?? key();
    this.timer = setInterval(() => this.tick(), 500);
    document.addEventListener('visibilitychange', this.looked);
  }
  /** Lets phones come in from now on. Throws a `LanError`. */
  static async open(about: Phones): Promise<Remotes> {
    if (typeof RTCPeerConnection === 'undefined') throw new LanError('unsupported');
    const all = new Remotes(about);
    try { await all.openDoor(); } catch (e) { all.close(); throw e; }
    return all;
  }

  /** Everybody who is there or whose place is kept, by `id`. */
  get all(): readonly Remote[] { return this.list; }
  /** Whether no more phones may come in. Those that are in, and those that come back, may. */
  get locked(): boolean { return this.shut; }
  lock(on = true): void { this.shut = on; }
  on<K extends keyof Events>(what: K, fn: Events[K]): () => void { this.listeners[what].add(fn); return () => this.listeners[what].delete(fn); }
  private emit<K extends keyof Events>(what: K, ...args: Parameters<Events[K]>): void { for (const fn of [...this.listeners[what]]) (fn as (...a: unknown[]) => void)(...args); }

  /** Sends a phone away and gives its place free. */
  remove(remote: Remote): void { remote.send({ k: 'bye' }); this.drop(remote); }
  /** Sends all of them away. For good: the next `open` has another code. */
  close(): void {
    if (this.over) return;
    this.over = true;
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.looked);
    for (const r of [...this.list]) this.remove(r);
    this.line?.close();
    this.line = null;
    keep(this.about.game, null);
  }

  private async openDoor(): Promise<void> {
    const peers = new Map<number, Peer | null>();
    const line = await this.about.meet.open({
      heard: (from, data) => {
        const m = (data ?? {}) as Signal & { game?: string; version?: string | number; key?: string; name?: string };
        const known = peers.get(from);
        if (known) { void known.take(m); return; }
        if (known === null || !m.sdp) return;
        peers.set(from, null);
        const refuse = (no: Why) => line.tell(from, { no });
        if (m.game !== this.about.game) return refuse('game');
        if (m.version !== this.about.version) return refuse('version');
        const secret = String(m.key ?? '');
        if (!/^\w{8,64}$/.test(secret)) return refuse('version');
        const old = this.list.find((r) => r.key === secret);
        if (!old && this.shut) return refuse('closed');
        const used = new Set([...this.list.map((r) => r.id), ...[...this.coming].filter(([k]) => k !== secret).map(([, id]) => id)]);
        const id = old?.id ?? Array.from({ length: this.about.most ?? 4 }, (_, i) => i).find((i) => !used.has(i));
        if (id === undefined) return refuse('full');
        const peer = new Peer((s) => line.tell(from, s));
        peers.set(from, peer);
        if (!old) this.coming.set(secret, id);
        peer.ready.then(() => { this.coming.delete(secret); this.enter(peer, id, secret, clean(m.name)); }, (e: LanError) => {
          this.coming.delete(secret);
          if (this.over) return;
          refuse(e.why === 'blocked' ? 'hostblocked' : e.why);
          this.emit('missed', e.why);
        });
        void peer.take(m);
      },
      lost: (moved) => {
        this.line = null;
        if (this.over) return;
        // The same tab was opened twice, and the other one has the code now.
        if (moved) { this.code = ''; this.key = key(); }
        this.emit('door', false);
        void this.reopen();
      },
    }, this.code || undefined, this.key);
    if (this.over) { line.close(); return; }
    this.line = line;
    this.code = line.code;
    keep(this.about.game, { code: this.code, key: this.key });
  }
  private async reopen(): Promise<void> {
    for (let wait = 500; !this.over && !this.line; wait = Math.min(wait * 2, 15000)) {
      await new Promise((r) => setTimeout(r, wait));
      if (this.over) return;
      try { await this.openDoor(); if (this.line) this.emit('door', true); } catch { /* Once more, later. */ }
    }
  }

  private enter(peer: Peer, id: number, secret: string, name: string): void {
    if (this.over) { peer.close(); return; }
    let r = this.list.find((o) => o.key === secret);
    const fresh = !r;
    // Another one may have come in at the same time, or the place was given up while the phone was on its way back.
    if (!r) {
      if (this.list.some((o) => o.id === id)) { peer.close(); return; }
      r = new Remote(id, name, secret);
      this.list = [...this.list, r].sort((a, b) => a.id - b.id);
    } else r.send({ k: 'bye' });
    r.name = name;
    r.meet(peer);
    const mine = r;
    peer.heard = (data) => { if (mine.has(peer)) this.note(mine, data); };
    peer.lost = () => { if (mine.has(peer)) { mine.meet(null); this.weigh(mine, true); } };
    r.send({ k: 'hello', id });
    if (document.visibilityState === 'hidden') r.send({ k: 'away', on: true });
    // The clocks are set at once, and not only with the next ticks.
    for (let i = 0; i < 6; i++) setTimeout(() => this.ask(mine), i * 40);
    if (fresh) this.emit('come', r); else this.weigh(r, false);
  }
  private ask(r: Remote): void { r.send({ k: 'ping', p: performance.now() }, true); }
  private note(r: Remote, data: string | ArrayBuffer): void {
    let m: any;
    if (typeof data !== 'string' || data.length > BIG * 2) return;
    try { m = JSON.parse(data); } catch { return; }
    r.heard = performance.now();
    if (m?.k === 'is') { r.report(m); if (r.away && !r.hidden) this.weigh(r, false); if (r.away) r.rest(); }
    else if (m?.k === 'pong') r.timed(Number(m.p), Number(m.t));
    else if (m?.k === 'away') { r.hidden = !!m.on; this.weigh(r, r.hidden); }
    else if (m?.k === 'say') this.emit('said', r, m.d);
    else if (m?.k === 'bye') this.drop(r);
  }
  private weigh(r: Remote, away: boolean): void {
    if (r.away === away) return;
    r.away = away;
    if (away) { r.since = performance.now(); r.rest(); }
    this.emit('away', r);
  }
  private drop(r: Remote): void {
    if (!this.list.includes(r)) return;
    this.list = this.list.filter((o) => o !== r);
    r.rest();
    r.meet(null);
    this.emit('gone', r);
  }
  private tick(): void {
    const now = performance.now();
    for (const r of this.list) {
      if (r.away && now - r.since > (this.about.back ?? 60) * 1000) { this.drop(r); continue; }
      this.ask(r);
      if (!r.away && now - r.heard > SILENT) this.weigh(r, true);
    }
  }
  private looked = (): void => { for (const r of this.list) r.send({ k: 'away', on: document.visibilityState === 'hidden' }); };
}
