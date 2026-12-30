import { type GuestSide, LanError, type Meet, tidy, type Why } from './meet';
import { Peer, type Signal } from './peer';

export interface About {
  /** Whoever joins must play the same version of the same game. */
  game: string;
  version: string | number;
  meet: Meet;
  /** How many can play, with the host. */
  seats?: number;
  /** What the others call this player. */
  name?: string;
  /** Says why this round cannot be shared. Anything but '' keeps a room from being opened or joined. */
  solo?: string;
}
export interface Seat { id: number; name: string; /** Looking at something else at the moment, or hard to reach. */ away: boolean; /** There and back, in milliseconds. */ ping: number }
export type Ended = 'left' | 'lost' | 'removed';
interface Events {
  /** Somebody came, went or was away. */
  seats: (all: readonly Seat[]) => void;
  said: (from: number, data: any) => void;
  /** Only for guests: it is over, because the host left or removed them, or the connection broke. */
  ended: (how: Ended) => void;
  /** Only for the host: somebody tried to come in and could not. `blocked` is for the host to put right. */
  missed: (why: Why) => void;
  /** Only for the host: the service that people find the room with is gone (false) or back (true). Whoever is in stays in. */
  door: (open: boolean) => void;
}

/** Between the engine's own parts. */
type Note = { k: string; [key: string]: unknown };
interface Guest { seat: Seat; peer: Peer; in: boolean; asked: number; heard: number }

const BIG = 65536;
const SILENT = 15000;
const clean = (name: unknown): string => Array.from(String(name ?? '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim()).slice(0, 16).join('');

/**
 * People on one local network who play together. One of them is the host; everybody else is connected
 * to the host, which passes on what they say to each other.
 */
export class Room {
  /** What others type to come in. */
  code = '';
  /** The own seat. The host has 0. */
  me = 0;
  readonly host: boolean;
  private all: Seat[] = [];
  private guests = new Map<number, Guest>();
  private up: Peer | null = null;
  private line: { close(): void } | null = null;
  private shut = false;
  private over = false;
  private timer = 0;
  private heardUp = 0;
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { seats: new Set(), said: new Set(), ended: new Set(), door: new Set(), missed: new Set() };
  private notes: ((from: number, note: Note | ArrayBuffer) => void) | null = null;
  private early: [number, Note | ArrayBuffer][] = [];
  private calls: { heard(from: number, data: any): void; over(): void } | null = null;

  private constructor(private about: About, host: boolean) {
    this.host = host;
    document.addEventListener('visibilitychange', this.looked);
    addEventListener('pagehide', this.unload);
    this.timer = setInterval(() => this.tick(), 1000) as unknown as number;
  }

  static async open(about: About): Promise<Room> {
    if (about.solo) throw new LanError('solo', about.solo);
    if (typeof RTCPeerConnection === 'undefined') throw new LanError('unsupported');
    const room = new Room(about, true);
    room.all = [{ id: 0, name: clean(about.name), away: false, ping: 0 }];
    try { await room.openDoor(); } catch (e) { room.finish(); throw e; }
    return room;
  }

  static async join(code: string, about: About): Promise<Room> {
    if (about.solo) throw new LanError('solo', about.solo);
    const c = tidy(code);
    if (!c) throw new LanError('unknown');
    const room = new Room(about, false);
    room.code = c;
    try { await room.knock(); } catch (e) { room.finish(); throw e; }
    return room;
  }

  get seats(): readonly Seat[] { return this.all; }
  get closed(): boolean { return this.over; }
  /** Whether more people may come in. A match closes the door when it begins. */
  get locked(): boolean { return this.shut; }

  /** Returns what stops the listening again. */
  on<K extends keyof Events>(what: K, fn: Events[K]): () => void { this.listeners[what].add(fn); return () => this.listeners[what].delete(fn); }
  private emit<K extends keyof Events>(what: K, ...args: Parameters<Events[K]>): void { for (const fn of [...this.listeners[what]]) (fn as (...a: unknown[]) => void)(...args); }

  /** To everybody else, or only to the seat `to`. `fast` may get lost and never waits. At most 64 KB. */
  say(data: unknown, how: { to?: number; fast?: boolean } = {}): void {
    const note: Note = { k: 'say', from: this.me, to: how.to, d: data };
    if (JSON.stringify(note).length > BIG) throw new Error('too much for one message');
    if (this.host) this.pass(note, !!how.fast); else this.send(0, note, how.fast);
  }

  /** Only the host: nobody new comes in, and the code is free for others; or they may again. */
  async lock(on = true): Promise<void> {
    if (!this.host || this.over || this.shut === on) return;
    this.shut = on;
    if (on) { this.line?.close(); this.line = null; } else await this.openDoor();
  }
  /** Only the host. */
  remove(id: number): void {
    const g = this.guests.get(id);
    if (!g) return;
    this.send(id, { k: 'bye', how: 'removed' });
    this.drop(g);
  }
  leave(): void {
    if (this.over) return;
    if (this.host) for (const id of this.guests.keys()) this.send(id, { k: 'bye', how: 'left' }); else this.send(0, { k: 'bye' });
    this.finish();
  }

  // ---- the host's door ----
  private async openDoor(): Promise<void> {
    const coming = new Map<number, Guest | null>();
    const line = await this.about.meet.open({
      heard: (from, data) => {
        const m = (data ?? {}) as Signal & { game?: string; version?: string | number };
        const known = coming.get(from);
        if (known) { void known.peer.take(m); return; }
        if (known === null || !m.sdp) return;
        const refuse = (no: Why) => { coming.set(from, null); line.tell(from, { no }); };
        if (m.game !== this.about.game) return refuse('game');
        if (m.version !== this.about.version) return refuse('version');
        if (this.shut) return refuse('closed');
        const used = new Set([0, ...[...this.guests.values()].map((g) => g.seat.id)]);
        const id = Array.from({ length: this.about.seats ?? 8 }, (_, i) => i).find((i) => !used.has(i));
        if (id === undefined) return refuse('full');
        const g: Guest = { seat: { id, name: '', away: false, ping: 0 }, peer: new Peer((s) => line.tell(from, s)), in: false, asked: 0, heard: performance.now() };
        // The seat is taken from now on, but nobody sees it until its player is really there.
        this.guests.set(id, g);
        coming.set(from, g);
        g.peer.heard = (d, fast) => this.fromGuest(g, d, fast);
        g.peer.lost = () => this.drop(g);
        g.peer.shaky = (on) => { if (g.in && g.seat.away !== on) { g.seat.away = on; this.tellSeats(); } };
        g.peer.ready.then(() => { g.heard = performance.now(); }, (e: LanError) => { if (!g.in && this.guests.get(id) === g) { line.tell(from, { no: e.why === 'blocked' ? 'hostblocked' : e.why }); this.drop(g); this.emit('missed', e.why); } });
        void g.peer.take(m);
      },
      lost: () => { this.line = null; this.emit('door', false); void this.reopen(); },
    }, this.code || undefined);
    // The room may have ended or closed its door meanwhile.
    if (this.over || this.shut) { line.close(); return; }
    this.line = line;
    this.code = line.code;
  }
  /** A phone that showed something else for a moment loses its line to the service. */
  private async reopen(): Promise<void> {
    for (let wait = 500; !this.over && !this.shut && !this.line; wait = Math.min(wait * 2, 15000)) {
      await new Promise((r) => setTimeout(r, wait));
      if (this.over || this.shut || this.line) return;
      try { await this.openDoor(); if (this.line) this.emit('door', true); } catch { /* Once more, later. */ }
    }
  }

  private fromGuest(g: Guest, data: string | ArrayBuffer, fast: boolean): void {
    g.heard = performance.now();
    if (typeof data !== 'string' || data.length > BIG) return;
    const m = read(data);
    if (!m) return;
    if (!g.in) {
      if (m.k !== 'hello') return;
      g.in = true;
      g.seat.name = clean(m.name);
      this.all = [...this.all, g.seat].sort((a, b) => a.id - b.id);
      this.send(g.seat.id, { k: 'hello', you: g.seat.id, seats: this.all });
      this.tellSeats();
    } else if (m.k === 'say' || m.k === 'call') { m.from = g.seat.id; this.pass(m, fast); }
    else if (m.k === 'pong') { g.seat.ping = Math.round(performance.now() - g.asked); }
    else if (m.k === 'away') { if (g.seat.away !== !!m.on) { g.seat.away = !!m.on; this.tellSeats(); } }
    else if (m.k === 'bye') this.drop(g);
    else this.note(g.seat.id, m);
  }
  /** Hands on what somebody said, to whom it is for. */
  private pass(m: Note, fast: boolean): void {
    for (const g of this.guests.values()) if (g.in && g.seat.id !== m.from && (m.to === undefined || m.to === g.seat.id)) this.send(g.seat.id, m, fast);
    if (m.from !== 0 && (m.to === undefined || m.to === 0)) this.got(m);
  }
  private got(m: Note): void { if (m.k === 'say') this.emit('said', Number(m.from), m.d); else this.calls?.heard(Number(m.from), m.d); }
  private drop(g: Guest): void {
    if (this.guests.get(g.seat.id) !== g) return;
    this.guests.delete(g.seat.id);
    g.peer.close();
    if (!g.in) return;
    this.all = this.all.filter((s) => s !== g.seat);
    this.tellSeats();
  }
  private tellSeats(): void {
    for (const g of this.guests.values()) if (g.in) this.send(g.seat.id, { k: 'seats', seats: this.all });
    this.emit('seats', this.all);
  }

  // ---- a guest's way in ----
  private async knock(): Promise<void> {
    let refused!: (e: LanError) => void;
    const no = new Promise<never>((_, f) => { refused = f; });
    no.catch(() => {});
    let peer: Peer | null = null;
    const waiting: Signal[] = [];
    const on: GuestSide = {
      heard: (data) => { const m = (data ?? {}) as Signal & { no?: Why }; if (m.no) refused(new LanError(m.no)); else if (peer) void peer.take(m); else waiting.push(m); },
      // Once both sides know each other's addresses it is not needed any more.
      lost: () => {},
    };
    const line = await this.about.meet.join(this.code, on);
    this.line = line;
    let first = true;
    peer = this.up = new Peer((s) => { line.tell(first ? { ...s, game: this.about.game, version: this.about.version } : s); first = false; });
    const welcome = new Promise<void>((yes) => {
      peer.heard = (data) => {
        this.heardUp = performance.now();
        const m = typeof data === 'string' ? read(data) : data;
        if (!m) return;
        if (m instanceof ArrayBuffer) this.note(0, m);
        else if (m.k === 'hello') { this.me = Number(m.you); this.all = m.seats as Seat[]; yes(); }
        else if (m.k === 'seats') { this.all = m.seats as Seat[]; this.emit('seats', this.all); }
        else if (m.k === 'say' || m.k === 'call') this.got(m);
        else if (m.k === 'ping') this.send(0, { k: 'pong' });
        else if (m.k === 'bye') this.end(m.how === 'removed' ? 'removed' : 'left');
        else this.note(0, m);
      };
    });
    for (const s of waiting) void peer.take(s);
    await peer.offer();
    await Promise.race([peer.ready, no]);
    peer.lost = () => this.end('lost');
    this.send(0, { k: 'hello', name: this.about.name });
    await Promise.race([welcome, no, new Promise<never>((_, f) => setTimeout(() => f(new LanError('unreachable')), 5000))]);
    line.close();
    this.line = null;
    this.looked();
  }

  // ---- both ----
  /** For `Match`: straight to one seat. A guest can only reach 0. @internal */
  send(to: number, note: Note | ArrayBuffer, fast = false): void {
    const peer = this.host ? this.guests.get(to)?.peer : this.up;
    peer?.send(note instanceof ArrayBuffer ? note : JSON.stringify(note), fast);
  }
  private note(from: number, note: Note | ArrayBuffer): void {
    if (this.notes) this.notes(from, note);
    // The host may begin before the guest has got around to it.
    else if (this.early.push([from, note]) > 200) this.early.shift();
  }
  /** `Match` begins to listen, or stops with null. @internal */
  attend(fn: ((from: number, note: Note | ArrayBuffer) => void) | null): void {
    this.notes = fn;
    if (fn) for (const [from, note] of this.early.splice(0)) fn(from, note);
  }

  /** `Voice` begins to listen, or stops with null. @internal */
  answer(calls: { heard(from: number, data: any): void; over(): void } | null): void { this.calls = calls; }
  /** For `Voice`: to everybody else or to one seat, by way of the host. @internal */
  call(data: unknown, to?: number): void {
    const note: Note = { k: 'call', from: this.me, to, d: data };
    if (this.host) this.pass(note, false); else this.send(0, note);
  }

  private tick(): void {
    const now = performance.now();
    for (const g of [...this.guests.values()]) {
      if (now - g.heard > (g.in ? SILENT : 40000)) this.drop(g); else if (g.in) { g.asked = now; this.send(g.seat.id, { k: 'ping' }); }
    }
    if (this.up && this.heardUp && now - this.heardUp > SILENT) this.end('lost');
  }
  private looked = (): void => {
    const away = document.visibilityState === 'hidden';
    if (!this.host) this.send(0, { k: 'away', on: away });
    else if (this.all[0] && this.all[0].away !== away) { this.all[0].away = away; this.tellSeats(); }
  };
  /** The page may come back from the cache of the browser, but its connections do not. */
  private unload = (): void => this.leave();
  private end(how: Ended): void { if (this.over) return; this.finish(); this.emit('ended', how); }
  private finish(): void {
    this.over = true;
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.looked);
    removeEventListener('pagehide', this.unload);
    this.line?.close();
    this.line = null;
    for (const g of this.guests.values()) g.peer.close();
    this.guests.clear();
    this.up?.close();
    this.calls?.over();
  }
}

function read(text: string): Note | null {
  try { const m = JSON.parse(text); return m && typeof m.k === 'string' ? m : null; } catch { return null; }
}
