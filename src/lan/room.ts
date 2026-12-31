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
  /**
   * When the host leaves or is gone, one of the others becomes the host and the room stays. Everybody
   * is then connected to everybody. A `Match` that is on needs `load` for it, or the room ends after all.
   */
  handover?: boolean;
}
export interface Seat { id: number; name: string; /** Looking at something else at the moment, or hard to reach. */ away: boolean; /** There and back, in milliseconds. */ ping: number }
export type Ended = 'left' | 'lost' | 'removed';
interface Events {
  /** Somebody came, went or was away. */
  seats: (all: readonly Seat[]) => void;
  said: (from: number, data: any) => void;
  /** Only with `handover`: another one is the host now. `id` is the seat, and may be the own one. */
  host: (id: number) => void;
  /** It is over, because the host left or removed this player, or the connection broke. The host only hears of it with `handover`. */
  ended: (how: Ended) => void;
  /** Only for the host: somebody tried to come in and could not. `blocked` is for the host to put right. */
  missed: (why: Why) => void;
  /** Only for the host: the service that people find the room with is gone (false) or back (true). Whoever is in stays in. */
  door: (open: boolean) => void;
}

/** What else uses the room, by the kind of its notes: `Voice` and `Chat`. */
type Part = 'call' | 'chat';
interface Hearer { heard(from: number, data: any): void; over(): void }
/** Between the engine's own parts. */
type Note = { k: string; [key: string]: unknown };
/** What a device has with another one. The host has one with everybody, and with `handover` so have all the others. */
interface Link {
  id: number; peer: Peer;
  /** Whether it is there and may be used. */
  open: boolean;
  /** Only the host: whether its player has a seat already. */
  in: boolean;
  /** Tells one attempt between two guests from the next. */
  n: number;
  heard: number; asked: number;
  /** Between guests: whether the other one hears the host, and is looking at something else. */
  ok: boolean; away: boolean;
}

const BIG = 65536;
const SILENT = 15000;
/** With `handover`: how long a match waits for its host, and how long a room waits after that for a new one. */
const WAIT = 5000;
const LAST = 10000;
/** Everybody says something every second. After this long, somebody does not at the moment. */
const FRESH = 3000;
const clean = (name: unknown): string => Array.from(String(name ?? '').replace(/[\p{C}\p{Z}]+/gu, ' ').trim()).slice(0, 16).join('');

/**
 * People on one local network who play together. One of them is the host; everybody else is connected
 * to the host, which passes on what they say to each other.
 *
 * With `handover` the guests are connected to each other as well, though they only use that to agree
 * on who follows when the host is gone. Every new host has a higher `term`. Whoever hears of one steps
 * down or follows, so a host that only slept for a while comes back as a guest, and there are never two.
 */
export class Room {
  /** What others type to come in. */
  code = '';
  /** The own seat. It stays the same, whoever is the host. Whoever opened the room has 0. */
  me = 0;
  private at = -1;
  private term = 0;
  private all: Seat[] = [];
  private links = new Map<number, Link>();
  private line: { close(): void } | null = null;
  private shut = false;
  private over = false;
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
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { seats: new Set(), said: new Set(), host: new Set(), ended: new Set(), door: new Set(), missed: new Set() };
  private notes: ((from: number, note: Note | ArrayBuffer) => void) | null = null;
  private swap: (() => void) | null = null;
  private early: [number, Note | ArrayBuffer][] = [];
  private parts = new Map<Part, Hearer>();

  private constructor(private about: About) {
    document.addEventListener('visibilitychange', this.looked);
    addEventListener('pagehide', this.unload);
    this.timer = setInterval(() => this.tick(), 1000) as unknown as number;
  }

  static async open(about: About): Promise<Room> {
    if (about.solo) throw new LanError('solo', about.solo);
    if (typeof RTCPeerConnection === 'undefined') throw new LanError('unsupported');
    const room = new Room(about);
    room.at = 0;
    room.all = [{ id: 0, name: clean(about.name), away: false, ping: 0 }];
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

  /** Whether this device is the host. With `handover` that can change, see the event `host`. */
  get host(): boolean { return this.at === this.me; }
  /** The seat of the host. */
  get lead(): number { return this.at; }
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
    if (this.host) this.pass(note, !!how.fast); else this.send(this.at, note, how.fast);
  }

  /** Only the host: nobody new comes in, and the code is free for others; or they may again. */
  async lock(on = true): Promise<void> {
    if (!this.host || this.over || this.shut === on) return;
    this.shut = on;
    // Whoever may have to follow has to know.
    if (this.about.handover) this.spread();
    if (on) { this.line?.close(); this.line = null; } else await this.openDoor();
  }
  /** Only the host. */
  remove(id: number): void {
    const l = this.links.get(id);
    if (!this.host || !l) return;
    this.send(id, { k: 'bye', how: 'removed' });
    this.drop(l);
  }
  /** With `handover` the others go on. For the host to end it for all, `remove` them first. */
  leave(): void {
    if (this.over) return;
    if (this.host) for (const id of this.links.keys()) this.send(id, { k: 'bye', how: 'left' }); else this.send(this.at, { k: 'bye' });
    this.finish();
  }

  // ---- the host's door ----
  private async openDoor(): Promise<void> {
    const coming = new Map<number, Link | null>();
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
        const used = new Set([this.me, ...this.links.keys()]);
        const id = Array.from({ length: this.about.seats ?? 8 }, (_, i) => i).find((i) => !used.has(i));
        if (id === undefined) return refuse('full');
        // The seat is taken from now on, but nobody sees it until its player is really there.
        const g = this.link(id, new Peer((s) => line.tell(from, s)));
        g.open = true;
        coming.set(from, g);
        g.peer.ready.then(() => { g.heard = performance.now(); }, (e: LanError) => { if (!g.in && this.links.get(id) === g) { line.tell(from, { no: e.why === 'blocked' ? 'hostblocked' : e.why }); this.drop(g); this.emit('missed', e.why); } });
        void g.peer.take(m);
      },
      lost: () => { this.line = null; this.emit('door', false); void this.reopen(); },
    }, this.code || undefined);
    // The room may have ended, closed its door or got another host meanwhile.
    if (this.over || this.shut || !this.host) { line.close(); return; }
    this.line = line;
    if (this.code !== line.code) { this.code = line.code; if (this.about.handover) this.spread(); }
  }
  /** A phone that showed something else for a moment loses its line to the service. */
  private async reopen(): Promise<void> {
    for (let wait = 500; this.host && !this.over && !this.shut && !this.line; wait = Math.min(wait * 2, 15000)) {
      await new Promise((r) => setTimeout(r, wait));
      if (!this.host || this.over || this.shut || this.line) return;
      try { await this.openDoor(); if (this.line) this.emit('door', true); } catch { /* Once more, later. */ }
    }
  }

  private fromGuest(g: Link, m: Note, fast: boolean): void {
    // Handed on for somebody else, by one who slept and does not know yet that it is the host no more.
    if (m.from !== undefined && m.from !== g.id) return;
    const seat = this.seat(g.id);
    if (!g.in) {
      if (m.k !== 'hello') return;
      g.in = true;
      this.all = [...this.all, { id: g.id, name: clean(m.name), away: false, ping: 0 }].sort((a, b) => a.id - b.id);
      this.send(g.id, { ...this.word('hello'), you: g.id });
      this.tellSeats();
    } else if (m.k === 'say' || m.k === 'call' || m.k === 'chat' || m.k === 'mesh') { m.from = g.id; this.pass(m, fast); }
    else if (m.k === 'pong') { if (seat) seat.ping = Math.round(performance.now() - g.asked); }
    else if (m.k === 'away') { if (seat && seat.away !== !!m.on) { seat.away = !!m.on; this.tellSeats(); } }
    else if (m.k === 'bye') this.drop(g);
    else if (m.k !== 'beat') this.note(g.id, m);
  }
  /** Hands on what somebody said, to whom it is for. */
  private pass(m: Note, fast: boolean): void {
    for (const g of this.links.values()) if (g.in && g.id !== m.from && (m.to === undefined || m.to === g.id)) this.send(g.id, m, fast);
    if (m.from !== this.me && (m.to === undefined || m.to === this.me)) this.got(m);
  }
  private got(m: Note): void { if (m.k === 'say') this.emit('said', Number(m.from), m.d); else if (m.k === 'call' || m.k === 'chat') this.parts.get(m.k)?.heard(Number(m.from), m.d); }
  private drop(g: Link, lost = false): void {
    if (this.links.get(g.id) !== g) return;
    this.links.delete(g.id);
    g.peer.close();
    if (!g.in) return;
    this.all = this.all.filter((s) => s.id !== g.id);
    const now = performance.now();
    if (lost) this.losses = [...this.losses.filter((t) => now - t < 5000), now];
    // All of them at once, or while this device stood still: it is this one that is cut off, and the others go on without it.
    if (lost && this.keeps && this.all.length === 1 && (this.losses.length > 1 || now - this.ticked > FRESH || now - this.slept < SILENT + LAST)) return this.end('lost');
    this.tellSeats();
  }
  private word(k: string): Note { return { k, t: this.term, id: this.at, seats: this.all, shut: this.shut, code: this.code }; }
  private spread(): void { for (const g of this.links.values()) if (g.in) this.send(g.id, this.word('seats')); }
  private tellSeats(): void { this.spread(); this.emit('seats', this.all); }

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
    peer = new Peer((s) => { line.tell(first ? { ...s, game: this.about.game, version: this.about.version } : s); first = false; });
    const up = this.link(-1, peer);
    const welcome = new Promise<void>((yes) => {
      up.peer.heard = (data) => {
        const m = typeof data === 'string' ? read(data) : null;
        if (m?.k !== 'hello') return;
        this.me = Number(m.you);
        this.links.delete(-1);
        this.links.set((up.id = this.at = Number(m.id)), up);
        up.open = true;
        up.heard = performance.now();
        up.peer.heard = (data, fast) => this.heard(up, data, fast);
        this.term = Number(m.t);
        this.seated(m);
        yes();
      };
    });
    for (const s of waiting) void peer.take(s);
    await peer.offer();
    await Promise.race([peer.ready, no]);
    this.send(-1, { k: 'hello', name: this.about.name });
    await Promise.race([welcome, no, new Promise<never>((_, f) => setTimeout(() => f(new LanError('unreachable')), 5000))]);
    line.close();
    this.line = null;
    this.looked();
  }

  private fromHost(m: Note): void {
    if (m.k === 'seats') { this.seated(m); this.emit('seats', this.all); this.weigh(); }
    else if (m.k === 'say' || m.k === 'call' || m.k === 'chat') this.got(m);
    else if (m.k === 'ping') this.send(this.at, { k: 'pong' });
    else if (m.k === 'mesh') this.meshed(m);
    else if (m.k === 'bye') {
      if (m.how === 'removed' || !this.keeps) return this.end(m.how === 'removed' ? 'removed' : 'left');
      this.resigned = true;
      this.cut(this.at);
      this.all = this.all.filter((s) => s.id !== this.at);
      this.emit('seats', this.all);
      this.weigh();
    } else this.note(this.at, m);
  }
  private seated(m: Note): void {
    this.all = m.seats as Seat[];
    this.shut = m.shut === true;
    this.code = String(m.code);
    this.awayAt = this.seat(this.at)?.away ? this.awayAt || performance.now() : 0;
    for (const id of [...this.links.keys()]) if (id !== this.at && !this.seat(id)) { this.cut(id); this.tries.delete(id); }
    this.mesh();
  }

  // ---- who follows when the host is gone ----
  /** Whether the room outlives its host. */
  private get keeps(): boolean { return !!this.about.handover && (!this.notes || !!this.swap); }
  /** Guests: connects to the other guests, by way of the host. Of two, always the one in the lower seat calls. */
  private mesh(): void {
    // Without the host there is nobody to hand it on.
    if (!this.about.handover || this.host || this.over || this.doubt) return;
    const now = performance.now();
    for (const { id } of this.all) {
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
    if (gone && now - this.goneAt > LAST) return this.end(this.resigned ? 'left' : 'lost');
    const others = this.all.filter((s) => s.id !== this.me && s.id !== this.at).map((s) => {
      const l = this.links.get(s.id), there = !!l?.open && now - l.heard < FRESH;
      return { id: s.id, there, ok: there && l!.ok, away: there ? l!.away : s.away };
    });
    const there = others.filter((o) => o.there);
    // Nobody at all: it is this device that is cut off.
    if (!there.length && others.some((o) => !o.away)) { if (!this.links.size) this.end(this.resigned ? 'left' : 'lost'); return; }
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
    const old = this.at, now = performance.now();
    this.term++;
    this.at = this.me;
    this.settled();
    this.losses = [];
    for (const [id, l] of [...this.links]) if (!l.open) this.cut(id); else { l.in = true; l.heard = now; }
    this.all = this.all.filter((s) => s.id === this.me || this.links.has(s.id)).map((s) => ({ ...s, ping: 0, away: s.id === this.me ? hidden() : s.id === old || this.links.get(s.id)!.away }));
    for (const id of this.links.keys()) this.send(id, this.word('lead'));
    this.swapped();
    if (!this.shut) void this.reopen();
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
    if (to?.open) this.beat(to); else this.end('lost');
    return true;
  }

  // ---- both ----
  private seat(id: number): Seat | undefined { return this.all.find((s) => s.id === id); }
  private link(id: number, peer: Peer): Link {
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
    if (this.host) return this.drop(l, true);
    this.links.delete(l.id);
    if (l.id === this.at) { if (this.keeps) this.weigh(); else this.end('lost'); }
  }
  private heard(l: Link, data: string | ArrayBuffer, fast: boolean): void {
    if (this.over || !l.open || this.links.get(l.id) !== l) return;
    l.heard = performance.now();
    if (typeof data !== 'string') { if (!this.host && l.id === this.at) this.note(l.id, data); return; }
    if (this.host && data.length > BIG) return;
    const m = read(data);
    if (!m) return;
    if (this.about.handover && (m.k === 'lead' || m.k === 'beat' || m.k === 'ping') && this.news(l, m)) return;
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
  /** `Match` begins to listen, or stops with null. `swap` is called when another one is the host. @internal */
  attend(fn: ((from: number, note: Note | ArrayBuffer) => void) | null, swap: (() => void) | null = null): void {
    this.notes = fn;
    this.swap = swap;
    if (fn) for (const [from, note] of this.early.splice(0)) fn(from, note);
  }

  /** `Voice` or `Chat` begins to listen, or stops with null. @internal */
  answer(part: Part, by: Hearer | null): void { if (by) this.parts.set(part, by); else this.parts.delete(part); }
  /** For `Voice` and `Chat`: to everybody else or to one seat, by way of the host. @internal */
  call(part: Part, data: unknown, to?: number): void {
    const note: Note = { k: part, from: this.me, to, d: data };
    if (this.host) this.pass(note, false); else this.send(this.at, note);
  }

  private tick(): void {
    const now = performance.now();
    // This device stood still, as phones do that show something else. What the others said meanwhile is still to come.
    if (now - this.ticked > FRESH) { this.slept = now; if (this.awayAt) this.awayAt = now; if (this.doubt) this.doubt = now; if (this.goneAt) this.goneAt = now; for (const l of this.links.values()) l.heard = now; }
    this.ticked = now;
    if (this.host) {
      for (const g of [...this.links.values()]) {
        if (now - g.heard > (g.in ? SILENT : 40000)) this.drop(g, true); else if (g.in) { g.asked = now; this.send(g.id, { k: 'ping', t: this.term, id: this.at }); }
        if (this.over) return;
      }
    } else if (this.at < 0) return;
    else if (this.keeps) {
      for (const l of this.links.values()) if (l.id !== this.at && l.open) this.beat(l);
      this.weigh();
      this.mesh();
    } else if (now - (this.links.get(this.at)?.heard ?? 0) > SILENT) this.end('lost');
  }
  private looked = (): void => {
    const away = hidden(), own = this.seat(this.me);
    if (!this.host) this.send(this.at, { k: 'away', on: away });
    else if (own && own.away !== away) { own.away = away; this.tellSeats(); }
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
    for (const l of this.links.values()) l.peer.close();
    this.links.clear();
    for (const part of [...this.parts.values()]) part.over();
  }
}

const hidden = (): boolean => document.visibilityState === 'hidden';
function read(text: string): Note | null {
  try { const m = JSON.parse(text); return m && typeof m.k === 'string' ? m : null; } catch { return null; }
}
