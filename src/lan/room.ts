import { type GuestSide, key, LanError, type Meet, tidy, type Why } from './meet';
import { Peer, type Signal, type Way } from './peer';
import type { Sign } from './nearby';
import { find, forget, keep, lay, take } from './ticket';
import { Wire } from './wire';
import { roomed } from '../picture';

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
  /**
   * When the host leaves or is gone, one of the others becomes the host and the room stays. Everybody
   * is then connected to everybody. A `Match` that is on needs `load` for it, or the room ends after all.
   */
  handover?: boolean;
  /**
   * For so many seconds the seat of somebody who dropped out is kept, 60 for instance. The device tries to come
   * back by itself, see the event `link`, and after its page was loaded anew with `Room.back`. The code
   * stays taken while a match is on. Without it, whoever is lost for 15 seconds is out.
   */
  back?: number;
}
export interface Seat { id: number; name: string; /** Looking at something else at the moment, or hard to reach. */ away: boolean; /** There and back, in milliseconds. */ ping: number; /** Only with `back`: dropped out, and the seat is kept for a while. */ gone: boolean }
export type Ended = 'left' | 'lost' | 'removed';
interface Events {
  /** Somebody came, went or was away. */
  seats: (all: readonly Seat[]) => void;
  said: (from: number, data: any) => void;
  /** Only with `handover`: another one is the host now. `id` is the seat, and may be the own one. */
  host: (id: number) => void;
  /** Only with `back`: this device dropped out and tries to come back (false), or is back (true). If it cannot, `ended` follows. */
  link: (up: boolean) => void;
  /** It is over, because the host left or removed this player, or the connection broke. The host only hears of it with `handover`. */
  ended: (how: Ended) => void;
  /** Only for the host: somebody tried to come in and could not. `blocked` is for the host to put right. */
  missed: (why: Why) => void;
  /** Only for the host: the service that people find the room with is gone (false) or back (true). Whoever is in stays in. */
  door: (open: boolean) => void;
}

/** What else uses the room, by the kind of its notes: `Voice`, `Chat`, `SharedMods` and `Teams`. `Beacon` is `near`, and has no notes. */
export type Part = 'call' | 'chat' | 'mods' | 'team' | 'near';
export const isPart = (k: string): k is Exclude<Part, 'near'> => k === 'call' || k === 'chat' || k === 'mods' || k === 'team';
export interface Hearer { heard(from: number, data: any): void; over(): void }
/** Between the engine's own parts. */
export type Note = { k: string; [key: string]: unknown };
/** What a device has with another one. The host has one with everybody, and with `handover` so have all the others. */
interface Link {
  id: number; peer: Way;
  /** Whether it is there and may be used. */
  open: boolean;
  /** Only the host: whether its player is in its seat already. */
  in: boolean;
  /** Tells one attempt between two guests from the next. */
  n: number;
  heard: number; asked: number;
  /** Between guests: whether the other one hears the host, and is looking at something else. */
  ok: boolean; away: boolean;
}

export const BIG = 65536;
export const SILENT = 15000;
/** With `handover`: how long a match waits for its host, and how long a room waits after that for a new one. */
const WAIT = 5000;
const LAST = 10000;
/** Everybody says something every second. After this long, somebody does not at the moment. */
export const FRESH = 3000;
/** With `back`: how long a guest hears nothing before it looks for the host by the code, and how long it asks there in vain before it takes over. */
const SURE = 3000;
/** How long the host may take to answer at the door, and how long a page that was loaded anew tries at most. */
const ANSWER = 4000;
const PAGE = 20000;
/** What one shows at the door who had a seat before. `t` only comes from a host who finds that another one has its code. */
export interface Pass { id: number; key: string; t?: number }
/** For a room, so that it is told from others. */
export const newId = (): string => key().slice(0, 12);
export const clean = (name: unknown): string => Array.from(String(name ?? '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim()).slice(0, 16).join('');

/**
 * People on one local network who play together. One of them is the host; everybody else is connected
 * to the host, which passes on what they say to each other.
 *
 * With `handover` the guests are connected to each other as well, though they only use that to agree
 * on who follows when the host is gone. Every new host has a higher `term`. Whoever hears of one steps
 * down or follows, so a host that only slept for a while comes back as a guest, and there are never two.
 *
 * With `back` whoever drops out knocks at the door again, with the secret of its seat. Any device that becomes the
 * host takes the old code with it, so there is always one place to look. That also brings two hosts together
 * who could not hear each other: the one that loses the code asks the other who of them stays.
 */
export class Room {
  /** What others type to come in. */
  code = '';
  /** The same on every device of this room, whoever is the host. No secret: `Nearby` shows it to everybody. */
  id = newId();
  /** The own seat. It stays the same, whoever is the host. Whoever opened the room has 0. */
  me = 0;
  private at = -1;
  private term = 0;
  private all: Seat[] = [];
  private links = new Map<number, Link>();
  private line: { close(): void } | null = null;
  private shut = false;
  private opening = false;
  private over = false;
  /** At the other end is a server and no player. */
  private far = false;
  private timer = 0;
  private ticked = performance.now();
  /** When this device last came back after it had stood still. */
  private slept = -Infinity;
  /** Only the host: when guests were lost, not when they left. */
  private losses: number[] = [];
  /** Guests: whether the host said goodbye, since when something is wrong with it, since when it is gone, and since when it has looked at something else. */
  private resigned = false;
  private doubt = 0;
  private goneAt = 0;
  private awayAt = 0;
  private tries = new Map<number, { n: number; at: number }>();
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { seats: new Set(), said: new Set(), host: new Set(), ended: new Set(), link: new Set(), door: new Set(), missed: new Set() };
  /** With `back`: while this device is out, until when it tries to come back. */
  private adrift: { until: number } | null = null;
  /** The secret of the own seat, those of all seats, and that of the door. Guests only know the last two with `handover`. */
  private mine = '';
  private keys: Record<number, string> = {};
  private door = '';
  /** Only the host: since when somebody is gone. */
  private since = new Map<number, number>();
  /** The number of the match on this device, and the one that the host has said. */
  private own: number | null = null;
  private told: number | null = null;
  private fresh: ((id: number) => void) | null = null;
  /** The others tell this player from the next one in its seat by it. @internal */
  self = Math.random().toString(36).slice(2, 10);
  private notes: ((from: number, note: Note | ArrayBuffer) => void) | null = null;
  private swap: (() => void) | null = null;
  private early: [number, Note | ArrayBuffer][] = [];
  private parts = new Map<Part, Hearer>();

  private constructor(private about: About) {
    roomed(1);
    document.addEventListener('visibilitychange', this.looked);
    addEventListener('pagehide', this.unload);
    this.timer = setInterval(() => this.tick(), 1000) as unknown as number;
  }

  static async open(about: About): Promise<Room> {
    if (about.solo) throw new LanError('solo', about.solo);
    if (typeof RTCPeerConnection === 'undefined') throw new LanError('unsupported');
    const room = new Room(about);
    room.at = 0;
    room.all = [{ id: 0, name: clean(about.name), away: false, ping: 0, gone: false }];
    room.keys[0] = room.mine = key();
    room.door = key();
    try { await room.openDoor(); } catch (e) { room.finish(); throw e; }
    return room;
  }

  static async join(code: string, about: About): Promise<Room> {
    if (about.solo) throw new LanError('solo', about.solo);
    const c = tidy(code);
    if (!c) throw new LanError('unknown');
    const room = new Room(about);
    room.code = c;
    try { await room.knock(); } catch (e) { room.finish(); throw e; }
    return room;
  }

  /** With `back`: the code of the room that this page, or one that was just closed, was in and may go back to. '' if there is none. */
  static before(about: About): string { return (about.back && find(about.game, about.version, about.back)?.code) || ''; }
  /**
   * With `back`: goes back to that room, into the same seat. If a match is on, `round` says so. Tries for 20
   * seconds at most and then throws a `LanError`; `closed` says that the seat is not kept any more.
   */
  static async back(about: About): Promise<Room> {
    if (about.solo) throw new LanError('solo', about.solo);
    const t = about.back ? find(about.game, about.version, about.back) : null;
    if (!t) throw new LanError('unknown');
    const room = new Room(about);
    Object.assign(room, { code: t.code, me: t.id, mine: t.key, self: t.self, adrift: { until: performance.now() + PAGE } });
    const why = await room.comeBack(false);
    if (!why) { take(about.game, t); return room; }
    room.finish();
    if (why === 'closed') forget(about.game, t.key);
    throw new LanError(why);
  }

  /** Whether this device is the host. With `handover` that can change, see the event `host`. */
  get host(): boolean { return this.at === this.me; }
  /** Whether a server decides, see `ServerRoom`. Then no player is the host, `lead` is -1, and `handover` counts for nothing. */
  get served(): boolean { return this.far; }
  /** The seat of the host, or -1 for a server. */
  get lead(): number { return this.at; }
  get seats(): readonly Seat[] { return this.all; }
  get closed(): boolean { return this.over; }
  /** False while this device dropped out and tries to come back, see `back`. */
  get linked(): boolean { return !this.adrift; }
  /** The number of the match that is on, as the host gave it to `Match`, or null. Whoever is back makes a `Match` with it. */
  get round(): number | null { return this.host ? this.own : this.told; }
  /** Whether more people may come in. A match closes the door when it begins. */
  get locked(): boolean { return this.shut; }

  /** Returns what stops the listening again. */
  on<K extends keyof Events>(what: K, fn: Events[K]): () => void { this.listeners[what].add(fn); return () => this.listeners[what].delete(fn); }
  private emit<K extends keyof Events>(what: K, ...args: Parameters<Events[K]>): void { this.stir(); for (const fn of [...this.listeners[what]]) (fn as (...a: unknown[]) => void)(...args); }
  /** For `Beacon`: what others see of this room may have changed. */
  private stir(): void { this.parts.get('near')?.heard(this.me, null); }
  /** For `Beacon`. @internal */
  get sign(): Sign { return { game: this.about.game, version: this.about.version, most: this.about.seats ?? 8, term: this.term, door: !this.adrift && (!!this.line || (this.shut && !this.about.back)) }; }

  /** To everybody else, or only to the seat `to`. `fast` may get lost and never waits. At most 64 KB. */
  say(data: unknown, how: { to?: number; fast?: boolean } = {}): void {
    const note: Note = { k: 'say', from: this.me, to: how.to, d: data };
    if (JSON.stringify(note).length > BIG) throw new Error('too much for one message');
    if (this.host) this.pass(note, !!how.fast); else this.send(this.at, note, how.fast);
  }

  /** Only the host: nobody new comes in, and the code is free for others, except with `back`; or they may again. */
  async lock(on = true): Promise<void> {
    if (!this.host || this.over || this.shut === on) return;
    this.shut = on;
    // Whoever may have to follow has to know.
    if (this.about.handover) this.spread();
    // Those who drop out still come in by it.
    if (this.about.back) return this.stir();
    if (!on) return this.openDoor();
    this.line?.close();
    this.line = null;
    this.stir();
  }
  /** Only the host. Also gives a seat free that is kept for somebody. */
  remove(id: number): void {
    const l = this.links.get(id);
    if (!this.host || id === this.me) return;
    if (!l) { if (this.seat(id)) { this.vacate(id); this.tellSeats(); } return; }
    this.send(id, { k: 'bye', how: 'removed' });
    this.drop(l);
  }
  /** With `handover` the others go on. For the host to end it for all, `remove` them first. */
  leave(): void {
    if (this.over) return;
    if (this.host) for (const id of this.links.keys()) this.send(id, { k: 'bye', how: 'left' }); else this.send(this.at, { k: 'bye' });
    forget(this.about.game, this.mine);
    this.finish();
  }

  // ---- the host's door ----
  private async openDoor(): Promise<void> {
    const coming = new Map<number, Link | null>();
    const line = await this.about.meet.open({
      heard: (from, data) => {
        const m = (data ?? {}) as Signal & { game?: string; version?: string | number; back?: Pass };
        const known = coming.get(from);
        if (known) { void known.peer.take(m); return; }
        if (known === null || (!m.sdp && !m.back)) return;
        const refuse = (no: Why) => { coming.set(from, null); line.tell(from, { no }); };
        if (m.game !== this.about.game) return refuse('game');
        if (m.version !== this.about.version) return refuse('version');
        let id: number | undefined;
        if (m.back && this.about.back) {
          if (m.back.t !== undefined) {
            if (m.back.key !== this.door) return refuse('closed');
            coming.set(from, null);
            const stay = this.term > m.back.t || (this.term === m.back.t && this.me <= m.back.id);
            line.tell(from, { stay });
            if (!stay) this.stepDown();
            return;
          }
          id = Number(m.back.id);
          if (id === this.me || !this.keys[id] || this.keys[id] !== m.back.key) return refuse('closed');
          const old = this.links.get(id);
          // Back before anybody has noticed. Should there still be a page, it was copied, and this one counts.
          if (old) { this.send(id, { k: 'bye', how: 'moved' }); this.drop(old, false, true); }
        } else {
          if (this.shut) return refuse('closed');
          const used = new Set([this.me, ...this.links.keys(), ...this.all.map((s) => s.id)]);
          id = Array.from({ length: this.about.seats ?? 8 }, (_, i) => i).find((i) => !used.has(i));
          if (id === undefined) return refuse('full');
        }
        // The seat is taken from now on, but nobody sees it until its player is really there.
        const g = this.link(id, new Peer((s) => line.tell(from, s)));
        g.open = true;
        coming.set(from, g);
        g.peer.ready.then(() => { g.heard = performance.now(); }, (e: LanError) => { if (!g.in && this.links.get(g.id) === g) { line.tell(from, { no: e.why === 'blocked' ? 'hostblocked' : e.why }); this.drop(g); this.emit('missed', e.why); } });
        void g.peer.take(m);
      },
      lost: (moved) => {
        this.line = null;
        if (!this.host || this.over || this.adrift) return;
        this.emit('door', false);
        if (moved && this.about.back) void this.compare(); else void this.reopen();
      },
    }, this.code || undefined, this.about.back ? this.door : undefined);
    // The room may have ended, closed its door or got another host meanwhile.
    if (!this.wanted || this.line) { line.close(); return; }
    this.line = line;
    if (this.code !== line.code) { this.code = line.code; if (this.about.handover) this.spread(); }
    this.stir();
    this.remember();
  }
  /** Whether this device should have a line at the door. */
  private get wanted(): boolean { return this.host && !this.over && !this.adrift && (!this.shut || !!this.about.back); }
  /** A phone that showed something else for a moment loses its line to the service. */
  private async reopen(): Promise<void> {
    // Twice at once, the second would take the code away from the first.
    if (this.opening) return;
    this.opening = true;
    for (let wait = 500; this.wanted && !this.line; wait = Math.min(wait * 2, 15000)) {
      await new Promise((r) => setTimeout(r, wait));
      if (!this.wanted || this.line) break;
      try { await this.openDoor(); if (this.line) this.emit('door', true); } catch { /* Once more, later. */ }
    }
    this.opening = false;
  }

  private fromGuest(g: Link, m: Note, fast: boolean): void {
    // Handed on for somebody else, by one who slept and does not know yet that it is the host no more.
    if (m.from !== undefined && m.from !== g.id) return;
    const seat = this.seat(g.id);
    if (!g.in) {
      if (m.k !== 'hello') return;
      g.in = true;
      if (seat) { Object.assign(seat, { gone: false, away: false, ping: 0 }); this.since.delete(g.id); this.fresh?.(g.id); }
      else {
        this.all = [...this.all, { id: g.id, name: clean(m.name), away: false, ping: 0, gone: false }].sort((a, b) => a.id - b.id);
        this.keys[g.id] = key();
      }
      this.send(g.id, { ...this.word('hello'), you: g.id, key: this.keys[g.id] });
      this.tellSeats();
    } else if (m.k === 'say' || isPart(m.k) || m.k === 'mesh') { m.from = g.id; this.pass(m, fast); }
    else if (m.k === 'pong') { if (seat) seat.ping = Math.round(performance.now() - g.asked); }
    else if (m.k === 'away') { if (seat && seat.away !== !!m.on) { seat.away = !!m.on; this.tellSeats(); } }
    else if (m.k === 'bye') this.drop(g, false, m.page === true);
    else if (m.k !== 'beat') this.note(g.id, m);
  }
  /** Hands on what somebody said, to whom it is for. */
  private pass(m: Note, fast: boolean): void {
    for (const g of this.links.values()) if (g.in && g.id !== m.from && (m.to === undefined || m.to === g.id)) this.send(g.id, m, fast);
    if (m.from !== this.me && (m.to === undefined || m.to === this.me)) this.got(m);
  }
  private got(m: Note): void { if (m.k === 'say') this.emit('said', Number(m.from), m.d); else if (isPart(m.k)) this.parts.get(m.k)?.heard(Number(m.from), m.d); }
  /** `lost` is one who says nothing any more, `page` one whose page was closed and may be loaded again. */
  private drop(g: Link, lost = false, page = false): void {
    if (this.links.get(g.id) !== g) return;
    this.links.delete(g.id);
    g.peer.close();
    if (!g.in) return;
    const now = performance.now();
    if (this.about.back && (lost || page)) { this.mark(g.id); this.since.set(g.id, now); } else this.vacate(g.id);
    if (lost) this.losses = [...this.losses.filter((t) => now - t < 5000), now];
    // All of them at once, or while this device stood still: it is this one that is cut off, and the others go on without it.
    if (lost && this.keeps && this.all.every((s) => s.id === this.me || s.gone) && (this.losses.length > 1 || now - this.ticked > FRESH || now - this.slept < SILENT + LAST)) return this.fail();
    this.tellSeats();
  }
  private mark(id: number): void { this.all = this.all.map((s) => (s.id === id ? { ...s, gone: true, away: true, ping: 0 } : s)); }
  private vacate(id: number): void { this.all = this.all.filter((s) => s.id !== id); delete this.keys[id]; this.since.delete(id); }
  private word(k: string): Note { return { k, t: this.term, id: this.at, room: this.id, seats: this.all, shut: this.shut, code: this.code, round: this.own, ...(this.about.back && this.about.handover ? { keys: this.keys, door: this.door } : {}) }; }
  private spread(): void { for (const g of this.links.values()) if (g.in) this.send(g.id, this.word('seats')); }
  private tellSeats(): void { this.spread(); this.emit('seats', this.all); }

  // ---- a guest's way in ----
  private async knock(): Promise<void> {
    let refused!: (e: LanError) => void;
    const no = new Promise<never>((_, f) => { refused = f; });
    no.catch(() => {});
    let peer: Way | null = null, wire: Wire | null = null;
    let answered = false;
    const again = !!this.adrift, pass: Pass | undefined = again ? { id: this.me, key: this.mine } : undefined;
    const waiting: Signal[] = [];
    const on: GuestSide = {
      heard: (data) => { answered = true; const m = (data ?? {}) as Signal & { no?: Why }; if (m.no) refused(new LanError(m.no)); else if (peer) void peer.take(m); else waiting.push(m); },
      // Once both sides know each other's addresses it is not needed any more. To a server there is nothing else.
      lost: () => wire?.broke(),
    };
    const line = await this.about.meet.join(this.code, on);
    if (this.over) { line.close(); throw new LanError('unknown'); }
    this.line = line;
    // The service may not have noticed yet that the host is gone, or the host sleeps.
    if (again) setTimeout(() => { if (!answered) refused(new LanError('unknown')); }, ANSWER);
    let first = true;
    const tell = (s: unknown) => { line.tell(first ? { ...(s as Signal), game: this.about.game, version: this.about.version, back: pass } : s); first = false; };
    peer = line.server ? (wire = new Wire(tell, () => line.close(), line.behind)) : new Peer(tell);
    const up = this.link(-1, peer);
    const welcome = new Promise<void>((yes) => {
      up.peer.heard = (data) => {
        const m = typeof data === 'string' ? read(data) : null;
        if (m?.k !== 'hello') return;
        const same = this.at === Number(m.id) && this.term === Number(m.t);
        this.me = Number(m.you);
        this.far = m.server === true;
        if (m.key) this.mine = String(m.key);
        this.links.delete(-1);
        this.links.set((up.id = this.at = Number(m.id)), up);
        up.open = true;
        up.heard = performance.now();
        up.peer.heard = (data, fast) => this.heard(up, data, fast);
        this.term = Number(m.t);
        this.adrift = null;
        if (again) this.settled();
        this.seated(m);
        this.remember();
        if (again) { if (same) this.emit('seats', this.all); else this.swapped(); if (!this.over) this.emit('link', true); }
        yes();
      };
    });
    for (const s of waiting) void peer.take(s);
    await peer.offer();
    await Promise.race([peer.ready, no]);
    this.send(-1, { k: 'hello', name: this.about.name });
    await Promise.race([welcome, no, new Promise<never>((_, f) => setTimeout(() => f(new LanError('unreachable')), 5000))]);
    if (!wire) line.close();
    this.line = null;
    this.looked();
  }

  private fromHost(m: Note): void {
    if (m.k === 'seats') { this.seated(m); this.emit('seats', this.all); this.weigh(); }
    else if (m.k === 'say' || isPart(m.k)) this.got(m);
    else if (m.k === 'ping') this.send(this.at, { k: 'pong' });
    else if (m.k === 'mesh') this.meshed(m);
    else if (m.k === 'bye') {
      if (m.how === 'moved') return this.end('lost');
      if (m.how === 'merge') return this.fail();
      if (m.how === 'removed' || !this.keeps) return this.end(m.how === 'removed' ? 'removed' : 'left');
      this.resigned = true;
      this.cut(this.at);
      if (this.about.back && m.page) this.mark(this.at); else this.vacate(this.at);
      this.emit('seats', this.all);
      this.weigh();
    } else this.note(this.at, m);
  }
  private seated(m: Note): void {
    this.all = m.seats as Seat[];
    if (typeof m.room === 'string') this.id = m.room;
    this.shut = m.shut === true;
    this.told = (m.round as number | null) ?? null;
    if (m.keys) { this.keys = m.keys as Record<number, string>; this.door = String(m.door); }
    if (this.code !== m.code) { this.code = String(m.code); this.remember(); }
    this.awayAt = this.seat(this.at)?.away ? this.awayAt || performance.now() : 0;
    for (const id of [...this.links.keys()]) if (id !== this.at && !(this.seat(id)?.gone === false)) { this.cut(id); this.tries.delete(id); }
    this.mesh();
  }

  // ---- who follows when the host is gone ----
  /** Whether the room outlives its host. */
  private get keeps(): boolean { return !!this.about.handover && !this.far && (!this.notes || !!this.swap); }
  /** Guests: connects to the other guests, by way of the host. Of two, always the one in the lower seat calls. */
  private mesh(): void {
    // Without the host there is nobody to hand it on.
    if (!this.about.handover || this.far || this.host || this.over || this.doubt) return;
    const now = performance.now();
    for (const { id, gone } of this.all) {
      if (gone) continue;
      const t = this.tries.get(id) ?? { n: 0, at: 0 };
      if (id <= this.me || id === this.at || this.links.has(id) || now < t.at) continue;
      this.tries.set(id, { n: t.n + 1, at: now + Math.min(30000, 2000 * 2 ** t.n) });
      const { peer } = this.dial(id, 1 + Math.floor(Math.random() * 1e9));
      // A busy Chrome sometimes cannot even begin. There is no use in waiting for that one.
      void peer.offer().catch(() => peer.close());
    }
  }
  private dial(id: number, n: number): Link {
    const l = this.link(id, new Peer((d) => this.send(this.at, { k: 'mesh', to: id, n, d })));
    l.n = n;
    l.peer.ready.then(() => { if (this.links.get(id) !== l) return; l.open = true; l.heard = performance.now(); this.tries.delete(id); this.beat(l); }, () => { if (this.links.get(id) !== l) return; this.links.delete(id); this.send(this.at, { k: 'mesh', to: id, n, no: true }); });
    return l;
  }
  private meshed(m: Note): void {
    const from = Number(m.from), d = (m.d ?? {}) as Signal;
    if (!this.about.handover || !this.seat(from)) return;
    if (d.sdp?.type === 'offer') { if (from >= this.me) return; this.cut(from); this.dial(from, Number(m.n)); }
    const l = this.links.get(from);
    if (!l || l.n !== m.n) return;
    // It did not work over there, so it is tried again.
    if (m.no) { if (!l.open) this.cut(from); } else void l.peer.take(d);
  }
  private beat(l: Link): void { l.peer.send(JSON.stringify({ k: 'beat', t: this.term, id: this.at, ok: !this.doubt, away: hidden() }), false); }

  /** Guests: looks whether the host is still there. If not, and if this is the one to follow, it does. */
  private weigh(): void {
    if (this.over || this.host || this.at < 0 || !this.keeps) return;
    const now = performance.now(), up = this.links.get(this.at);
    // Just awake again, this device cannot say yet who was silent.
    if (now - this.ticked > FRESH) return;
    const gone = this.resigned || !up?.open || now - up.heard > (this.notes ? WAIT : SILENT);
    // Its page is there, but the round stands still.
    const idle = !!this.notes && !!this.awayAt && now - this.awayAt > WAIT;
    if ((gone || idle) !== !!this.doubt) { this.doubt = gone || idle ? now : 0; for (const l of this.links.values()) if (l !== up && l.open) this.beat(l); }
    this.goneAt = gone ? this.goneAt || now : 0;
    if (!this.doubt || (!gone && hidden())) return;
    if (gone && now - this.goneAt > LAST) return this.fail(this.resigned ? 'left' : 'lost');
    const others = this.all.filter((s) => s.id !== this.me && s.id !== this.at && !s.gone).map((s) => {
      const l = this.links.get(s.id), there = !!l?.open && now - l.heard < FRESH;
      return { id: s.id, there, ok: there && l!.ok, away: there ? l!.away : s.away };
    });
    const there = others.filter((o) => o.there);
    // With `back` nobody has to guess who is cut off: whoever still gets to the door finds the host there, or nobody.
    if (this.about.back && gone && !this.resigned && (!others.length || (now - this.goneAt > SURE && (!there.length || there.some((o) => o.ok))))) return this.fail();
    // Nobody at all: it is this device that is cut off.
    if (!there.length && others.some((o) => !o.away)) { if (!this.links.size) this.fail(this.resigned ? 'left' : 'lost'); return; }
    // Somebody still hears the host, so it is only the way from here that broke.
    if (!this.resigned && there.some((o) => o.ok)) return;
    const [first] = [{ id: this.me, away: hidden() }, ...there].sort((a, b) => +a.away - +b.away || a.id - b.id);
    if (first.id !== this.me) return;
    // One who comes before may only be out of reach from here.
    if (now - this.doubt < 2000 && others.some((o) => o.id < this.me && !o.there && !o.away)) return;
    this.follow();
  }
  /** This device becomes the host. */
  private follow(): void {
    const old = this.at, now = performance.now(), again = !!this.adrift;
    this.term++;
    this.at = this.me;
    this.adrift = null;
    this.settled();
    this.losses = [];
    for (const [id, l] of [...this.links]) if (!l.open) this.cut(id); else { l.in = true; l.heard = now; }
    const here = (s: Seat) => s.id === this.me || this.links.has(s.id);
    this.since.clear();
    if (this.about.back) for (const s of this.all) if (!here(s)) { this.mark(s.id); this.since.set(s.id, now); }
    this.all = this.all.filter((s) => this.about.back || here(s)).map((s) => (!here(s) ? s : { ...s, gone: false, ping: 0, away: s.id === this.me ? hidden() : s.id === old || this.links.get(s.id)!.away }));
    for (const id of this.links.keys()) this.send(id, this.word('lead'));
    if (old === this.me) this.emit('seats', this.all); else this.swapped();
    this.remember();
    if (again) this.emit('link', true);
    void this.reopen();
  }
  /** Somebody else is the host, and says so itself. */
  private accept(l: Link, m: Note): void {
    if (this.host) {
      this.line?.close();
      this.line = null;
      for (const [id, g] of [...this.links]) if (!g.in) this.cut(id);
    }
    this.term = Number(m.t);
    this.at = l.id;
    this.settled();
    this.seated(m);
    this.swapped();
    this.looked();
  }

  // ---- back after it was lost ----
  private remember(): void { if (this.about.back && !this.over && (this.about.handover || !this.host)) keep(this.about.game, this.ticket()); }
  private ticket() { return { code: this.code, id: this.me, key: this.mine, self: this.self, version: this.about.version }; }
  /** It is over, or with `back` only for now. */
  private fail(how: Ended = 'lost'): void { if (this.about.back && !this.over) this.drift(); else this.end(how); }
  private drift(): void {
    if (this.adrift) return;
    this.adrift = { until: performance.now() + this.about.back! * 1000 };
    this.line?.close();
    this.line = null;
    for (const id of [...this.links.keys()]) this.cut(id);
    this.settled();
    this.emit('link', false);
    void this.comeBack(true).then((why) => { if (why) this.end('lost'); });
  }
  /**
   * Knocks until the host opens, and says why not when it gives up. One that was in the round until now becomes
   * the host itself when it gets to the door and nobody is there.
   */
  private async comeBack(live: boolean): Promise<Why | null> {
    let alone = 0;
    for (let wait = live ? 300 : 0; ; wait = Math.min(3000, 300 + wait * 1.5)) {
      await new Promise((r) => setTimeout(r, wait));
      if (this.over || !this.adrift) return null;
      const at = performance.now();
      try { await this.knock(); return null; } catch (e) {
        if (this.over || !this.adrift) return null;
        this.cut(-1);
        this.line?.close();
        this.line = null;
        const why = e instanceof LanError ? e.why : 'unreachable', now = performance.now();
        if (why === 'closed' || why === 'game' || why === 'version') return why;
        if (why === 'unknown') alone ||= at; else alone = 0;
        if (alone && live && this.keeps && !hidden() && now - alone > SURE) { this.follow(); return null; }
        if (now > this.adrift.until || (alone && !live && now - alone > LAST)) return why;
      }
    }
  }
  /** Another device has the code of this room now, so it is a host as well. One of them has to step down. */
  private async compare(): Promise<void> {
    let done = false, line: { close(): void } | null = null;
    const stay = await new Promise<boolean>((yes) => {
      setTimeout(() => yes(false), ANSWER);
      this.about.meet.join(this.code, { heard: (d) => yes((d as { stay?: boolean })?.stay === true), lost: () => yes(false) }).then((l) => {
        if (done) return l.close();
        line = l;
        l.tell({ game: this.about.game, version: this.about.version, back: { id: this.me, key: this.door, t: this.term } satisfies Pass });
      }, () => yes(false));
    });
    done = true;
    (line as { close(): void } | null)?.close();
    if (!this.wanted || this.line) return;
    if (stay) this.stepDown(); else void this.reopen();
  }
  /** The guests of this host go over to the other one as well. */
  private stepDown(): void {
    for (const id of this.links.keys()) this.send(id, { k: 'bye', how: 'merge' });
    this.drift();
  }
  private settled(): void {
    this.resigned = false;
    this.doubt = this.goneAt = this.awayAt = 0;
    this.early = [];
    this.tries.clear();
    // Until they say otherwise.
    for (const l of this.links.values()) l.ok = true;
  }
  private swapped(): void {
    if (this.notes && !this.swap) return this.end('lost');
    this.swap?.();
    this.emit('seats', this.all);
    if (!this.over) this.emit('host', this.at);
  }
  /** Compares what the other one knows about the host. Of two who followed at the same time, the one in the lower seat stays. */
  private news(l: Link, m: Note): boolean {
    const [t, id] = [Number(m.t), Number(m.id)];
    if (!Number.isSafeInteger(t) || (t === this.term && id === this.at)) return false;
    if (t < this.term || (t === this.term && id > this.at)) { this.send(l.id, this.word('lead')); return true; }
    if (id === this.me) return true;
    if (id === l.id) { if (m.k === 'lead') this.accept(l, m); else this.beat(l); return true; }
    // Only the new host itself has the whole word. Asked with an old term, it gives it.
    const to = this.links.get(id);
    if (to?.open) this.beat(to); else this.fail();
    return true;
  }

  // ---- both ----
  private seat(id: number): Seat | undefined { return this.all.find((s) => s.id === id); }
  private link(id: number, peer: Way): Link {
    const l: Link = { id, peer, open: false, in: false, n: 0, heard: performance.now(), asked: 0, ok: true, away: false };
    this.links.set(id, l);
    peer.heard = (data, fast) => this.heard(l, data, fast);
    peer.lost = () => this.lost(l);
    peer.shaky = (on) => { const seat = this.seat(l.id); if (this.host && l.in && seat && seat.away !== on) { seat.away = on; this.tellSeats(); } };
    return l;
  }
  private cut(id: number): void { const l = this.links.get(id); this.links.delete(id); l?.peer.close(); }
  private lost(l: Link): void {
    if (this.over || this.links.get(l.id) !== l) return;
    if (this.adrift) return this.cut(l.id);
    if (this.host) return this.drop(l, true);
    this.links.delete(l.id);
    if (l.id === this.at) { if (this.keeps) this.weigh(); else this.fail(); }
  }
  private heard(l: Link, data: string | ArrayBuffer, fast: boolean): void {
    if (this.over || !l.open || this.links.get(l.id) !== l) return;
    l.heard = performance.now();
    if (typeof data !== 'string') { if (!this.host && l.id === this.at) this.note(l.id, data); return; }
    if (this.host && data.length > BIG) return;
    const m = read(data);
    if (!m) return;
    if (this.about.handover && !this.far && (m.k === 'lead' || m.k === 'beat' || m.k === 'ping') && this.news(l, m)) return;
    if (this.host) this.fromGuest(l, m, fast);
    else if (l.id === this.at) this.fromHost(m);
    else if (m.k === 'beat') { l.ok = m.ok === true; l.away = m.away === true; this.weigh(); }
  }
  /** For `Match`: straight to one seat. A guest only has something to say to the host. @internal */
  send(to: number, note: Note | ArrayBuffer, fast = false): void { this.links.get(to)?.peer.send(note instanceof ArrayBuffer ? note : JSON.stringify(note), fast); }
  private note(from: number, note: Note | ArrayBuffer): void {
    if (this.notes) this.notes(from, note);
    // The host may begin before the guest has got around to it.
    else if (this.early.push([from, note]) > 200) this.early.shift();
  }
  /** `Match` begins to listen, or stops with null. `swap` is called when another one is the host, `fresh` when somebody is back who may begin to count anew. @internal */
  attend(fn: ((from: number, note: Note | ArrayBuffer) => void) | null, swap: (() => void) | null = null, how: { round: number; fresh: (id: number) => void } | null = null): void {
    this.notes = fn;
    this.swap = swap;
    this.fresh = how?.fresh ?? null;
    const own = how?.round ?? null;
    if (own !== this.own) { this.own = own; if (this.host) this.spread(); this.stir(); }
    if (fn) for (const [from, note] of this.early.splice(0)) fn(from, note);
  }

  /** `Voice`, `Chat`, `SharedMods`, `Teams` or `Beacon` begins to listen, or stops with null. @internal */
  answer(part: Part, by: Hearer | null): void { if (by) this.parts.set(part, by); else this.parts.delete(part); }
  /** For `Voice`, `Chat`, `SharedMods` and `Teams`: to everybody else or to one seat, by way of the host. @internal */
  call(part: Part, data: unknown, to?: number): void {
    const note: Note = { k: part, from: this.me, to, d: data };
    if (this.host) this.pass(note, false); else this.send(this.at, note);
  }

  private tick(): void {
    const now = performance.now();
    // This device stood still, as phones do that show something else. What the others said meanwhile is still to come.
    if (now - this.ticked > FRESH) { this.slept = now; if (this.awayAt) this.awayAt = now; if (this.doubt) this.doubt = now; if (this.goneAt) this.goneAt = now; for (const l of this.links.values()) l.heard = now; }
    this.ticked = now;
    if (this.adrift) return;
    if (this.host) {
      const free = [...this.since].filter(([, at]) => now - at > this.about.back! * 1000);
      for (const [id] of free) this.vacate(id);
      if (free.length) this.tellSeats();
      for (const g of [...this.links.values()]) {
        if (now - g.heard > (g.in ? SILENT : 40000)) this.drop(g, true); else if (g.in) { g.asked = now; this.send(g.id, { k: 'ping', t: this.term, id: this.at }); }
        if (this.over) return;
      }
    } else if (this.at < 0 && !this.far) return;
    else if (this.keeps) {
      for (const l of this.links.values()) if (l.id !== this.at && l.open) this.beat(l);
      this.weigh();
      this.mesh();
    } else if (now - (this.links.get(this.at)?.heard ?? 0) > SILENT) this.fail();
  }
  private looked = (): void => {
    if (this.adrift) return;
    const away = hidden(), own = this.seat(this.me);
    if (!this.host) this.send(this.at, { k: 'away', on: away });
    else if (own && own.away !== away) { own.away = away; this.tellSeats(); }
  };
  /** The page may come back from the cache of the browser, but its connections do not. */
  private unload = (): void => {
    // A host whose room ends with it has nothing to come back to.
    if (!this.about.back || !this.mine || (this.host && !this.keeps)) return this.leave();
    lay(this.about.game, this.ticket());
    if (this.adrift) return;
    if (this.host) for (const id of this.links.keys()) this.send(id, { k: 'bye', how: 'left', page: true }); else this.send(this.at, { k: 'bye', page: true });
    this.drift();
  };
  private end(how: Ended): void { if (this.over) return; forget(this.about.game, this.mine); this.finish(); this.emit('ended', how); }
  private finish(): void {
    if (!this.over) roomed(-1);
    this.over = true;
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.looked);
    removeEventListener('pagehide', this.unload);
    this.line?.close();
    this.line = null;
    for (const l of this.links.values()) l.peer.close();
    this.links.clear();
    for (const part of [...this.parts.values()]) part.over();
  }
}

const hidden = (): boolean => document.visibilityState === 'hidden';
function read(text: string): Note | null {
  try { const m = JSON.parse(text); return m && typeof m.k === 'string' ? m : null; } catch { return null; }
}
