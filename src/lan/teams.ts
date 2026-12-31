import type { Part } from './room';

/** What this needs of its room: a `Room`, a `ServerRoom`, or what a game brings that has a room of its own. */
export interface TeamRoom {
  /** The own seat, or -1 for a server, which has none. */
  readonly me: number;
  readonly lead: number;
  readonly host: boolean;
  readonly closed: boolean;
  readonly seats: readonly { id: number; gone?: boolean }[];
  /** Runs when somebody came or went, when another one leads, and when this device is back. */
  on(what: 'seats', fn: () => void): () => void;
  /** Hands on what comes in from the others for this part, or stops with null. */
  answer(part: Part, by: { heard(from: number, data: any): void; over(): void } | null): void;
  /** To everybody else, or to one seat. Nothing may get lost or change its order. */
  call(part: Part, data: unknown, to?: number): void;
}
export interface TeamsAbout {
  /** How many teams there are, 2 unless said otherwise, 8 at most. */
  teams?: number;
  /** How many people fit into each, or into each of them by its number. */
  size: number | readonly number[];
  /** All on one side, against the computer for instance. Whoever has no place there goes to the next team. */
  together?: boolean;
}
type Ask = { t: 'join'; team: number } | { t: 'move'; id: number; team: number } | { t: 'even' | 'shuffle' } | { t: 'set'; to: Partial<TeamsAbout> } | { t: 'lock'; on: boolean };
/** Between two devices. Only the one who leads says `now`. */
type Word = Ask | { t: 'hi' } | { t: 'no' } | { t: 'now'; sizes: number[]; together: boolean; locked: boolean; at: [number, number][] };

const MOST = 8;
const NONE = -1;
const count = (n: unknown): number => (Number.isSafeInteger(n) && (n as number) > 0 ? (n as number) : 0);

/**
 * Who is in which team, the same on every device of a room. Whoever comes in gets a place in the smallest team, and
 * may go over to another one that is not full. The one who leads decides, so two never get the last place at once,
 * and also moves others, makes the teams even or shuffles them. When another one becomes the host, all stay where they are.
 *
 * Teams have numbers from 0. Every device makes one of these as soon as it has a room. At the beginning of a round
 * the host hands out who is where, or calls `lock`, so that nobody goes over while it is on.
 */
export class Teams {
  private sizes: number[];
  private one: boolean;
  private shut = false;
  /** Where everybody has a place, in the order in which they came, or -1 for nowhere. `together` leaves it as it is. */
  private at = new Map<number, number>();
  private led: number;
  /** Where this player wants to go and has no answer yet. */
  private wish = NONE;
  private over = false;
  private listeners = new Set<() => void>();
  private off: () => void;

  /** `about` counts on the device that leads. The others get to know it from there. */
  constructor(private room: TeamRoom, about: TeamsAbout) {
    this.sizes = sized(about.teams ?? 2, about.size);
    this.one = about.together === true;
    this.led = room.lead;
    this.off = room.on('seats', () => this.seated());
    room.answer('team', { heard: (from, word) => this.heard(from, word), over: () => this.close() });
    if (room.closed) this.close(); else if (room.host) { this.fill(); this.tell(); } else this.greet();
  }

  /** How many can be in each team. */
  get size(): readonly number[] { return this.sizes; }
  /** Whether all are on one side for now. */
  get together(): boolean { return this.one; }
  get locked(): boolean { return this.shut; }
  /** The seats in each team. */
  get all(): readonly (readonly number[])[] { const by: number[][] = this.sizes.map(() => []); for (const [id, team] of this.places()) by[team]?.push(id); return by; }
  /** The team of a seat, or -1 when there is no place for it. */
  of(id: number): number { return this.places().get(id) ?? NONE; }
  /** The own team. */
  get mine(): number { return this.of(this.room.me); }
  full(team: number): boolean { return this.left(team) <= 0; }
  /** The seat of the one who may do more than change its own team: the host, or on a server whoever has the lowest seat. */
  get boss(): number { return this.room.lead >= 0 ? this.room.lead : Math.min(...this.room.seats.filter((s) => !s.gone).map((s) => s.id)); }

  /** This player goes over to another team. False when that cannot be, because it is full for instance. */
  join(team: number): boolean {
    if (this.over || !this.may(this.room.me, { t: 'join', team })) return false;
    if (!this.room.host) this.wish = team;
    return this.ask({ t: 'join', team });
  }
  /** Only the `boss`, like all that follow: puts somebody into another team. */
  move(id: number, team: number): boolean { return this.ask({ t: 'move', id, team }); }
  /** Moves as few as it takes for the teams to be as big as each other, the ones who came last. */
  even(): boolean { return this.ask({ t: 'even' }); }
  /** Teams as big as each other, by chance. */
  shuffle(): boolean { return this.ask({ t: 'shuffle' }); }
  /** Another number or size of teams, or all on one side. Whoever still fits stays. */
  set(to: Partial<TeamsAbout>): boolean { return this.ask({ t: 'set', to }); }
  /** Nobody changes teams any more. Whoever comes in still gets a place. */
  lock(on = true): boolean { return this.ask({ t: 'lock', on }); }

  /** Runs whenever anything here is different. Returns what stops it again. */
  on(what: 'change', fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  /** Leaving the room does it by itself. */
  close(): void {
    if (this.over) return;
    this.over = true;
    this.off();
    this.room.answer('team', null);
    this.listeners.clear();
  }

  // ---- places ----
  private places(): Map<number, number> {
    if (!this.one) return this.at;
    const left = [...this.sizes];
    return new Map([...this.at.keys()].map((id) => { const team = left.findIndex((n) => n > 0); if (team >= 0) left[team]--; return [id, team]; }));
  }
  private many(team: number): number { let n = 0; for (const t of this.at.values()) if (t === team) n++; return n; }
  private left(team: number): number { return (this.sizes[team] ?? 0) - this.many(team); }
  /** The smallest team that is not full, or -1. */
  private smallest(): number { return this.sizes.reduce((best, _, t) => (this.left(t) > 0 && (best < 0 || this.many(t) < this.many(best)) ? t : best), NONE); }
  /** Takes out whoever is gone, and finds a place for those who have none. */
  private fill(): void {
    const here = new Set(this.room.seats.map((s) => s.id));
    for (const id of [...this.at.keys()]) if (!here.has(id)) this.at.delete(id);
    for (const id of here) if ((this.at.get(id) ?? NONE) < 0) this.at.set(id, this.smallest());
  }

  // ---- who decides ----
  private may(from: number, w: Ask): boolean {
    if (w.t === 'join' || w.t === 'move') {
      const id = w.t === 'join' ? from : w.id;
      if (w.t === 'move' && !this.bosses(from)) return false;
      return !this.shut && !this.one && this.at.has(id) && (this.at.get(id) === w.team || this.left(w.team) > 0);
    }
    return this.bosses(from) && (w.t === 'set' || w.t === 'lock' || (!this.shut && !this.one));
  }
  private bosses(id: number): boolean { return id === this.boss || (id === NONE && this.room.host); }
  private ask(w: Ask): boolean {
    if (this.over || !this.may(this.room.me, w)) return false;
    if (this.room.host) this.act(w, this.room.me); else this.room.call('team', w, this.room.lead);
    return true;
  }
  private act(w: Ask, from: number): void {
    const before = this.text();
    if (w.t === 'join' || w.t === 'move') this.at.set(w.t === 'join' ? from : w.id, w.team);
    else if (w.t === 'lock') this.shut = w.on === true;
    else if (w.t === 'set') {
      const { teams, size, together } = w.to;
      if (typeof together === 'boolean') this.one = together;
      if (teams !== undefined || size !== undefined) {
        this.sizes = sized(teams ?? this.sizes.length, size ?? this.sizes);
        const left = [...this.sizes];
        for (const [id, team] of this.at) if (team >= 0 && !(left[team]-- > 0)) this.at.set(id, NONE);
      }
      this.fill();
    } else {
      if (w.t === 'shuffle') {
        const ids = [...this.at.keys()];
        for (let i = ids.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [ids[i], ids[k]] = [ids[k], ids[i]]; }
        for (const id of ids) this.at.set(id, NONE);
        for (const id of ids) this.at.set(id, this.smallest());
      }
      for (;;) {
        const big = this.sizes.reduce((best, _, t) => (this.many(t) > this.many(best) ? t : best), 0), small = this.smallest();
        if (small < 0 || this.many(big) - this.many(small) < 2) break;
        this.at.set([...this.at].filter(([, t]) => t === big).pop()![0], small);
      }
    }
    if (this.text() !== before) { this.tell(); this.changed(); }
  }

  // ---- between the devices ----
  private now(): Word { return { t: 'now', sizes: this.sizes, together: this.one, locked: this.shut, at: [...this.at] }; }
  private text(): string { return JSON.stringify(this.now()); }
  private tell(to?: number): void { this.room.call('team', this.now(), to); }
  /** Asks the one who leads how things stand, and again for what has no answer yet. */
  private greet(): void {
    this.room.call('team', { t: 'hi' } satisfies Word, this.room.lead);
    this.again();
  }
  private again(): void { if (this.wish >= 0) this.room.call('team', { t: 'join', team: this.wish } satisfies Word, this.room.lead); }
  private seated(): void {
    if (this.over) return;
    const { host, lead } = this.room, other = lead !== this.led, before = this.text();
    this.led = lead;
    if (host) {
      this.fill();
      const { wish } = this;
      this.wish = NONE;
      if (wish >= 0 && this.may(this.room.me, { t: 'join', team: wish })) this.at.set(this.room.me, wish);
      // Somebody may be back who has missed something.
      this.tell();
    } else if (other) this.greet(); else this.again();
    if (other || this.text() !== before) this.changed();
  }
  private changed(): void { for (const fn of [...this.listeners]) fn(); }

  /** Others can send anything. */
  private heard(from: number, w: Word): void {
    if (this.over || !w || typeof w !== 'object') return;
    if (this.room.host) {
      if (w.t === 'hi') return this.tell(from);
      const ask = clean(w);
      if (!ask) return;
      if (this.may(from, ask)) { const before = this.text(); this.act(ask, from); if (this.text() === before) this.tell(from); } else this.room.call('team', { t: 'no' } satisfies Word, from);
    } else if (from !== this.room.lead) return;
    else if (w.t === 'no') this.wish = NONE;
    else if (w.t === 'now' && Array.isArray(w.sizes) && Array.isArray(w.at)) {
      const before = this.text();
      this.sizes = sized(w.sizes.length, w.sizes);
      this.one = w.together === true;
      this.shut = w.locked === true;
      this.at = new Map(w.at.filter((p) => Array.isArray(p) && Number.isSafeInteger(p[0])).map(([id, team]) => [id, this.sizes[team] ? team : NONE]));
      if (this.at.get(this.room.me) === this.wish) this.wish = NONE;
      if (this.text() !== before) this.changed();
    }
  }
}

function sized(teams: number, size: number | readonly number[]): number[] {
  return Array.from({ length: Math.max(1, Math.min(MOST, count(teams))) }, (_, t) => count(typeof size === 'number' ? size : size[t] ?? size[size.length - 1]));
}
function clean(w: any): Ask | null {
  if (w.t === 'join') return { t: 'join', team: Number(w.team) };
  if (w.t === 'move') return { t: 'move', id: Number(w.id), team: Number(w.team) };
  if (w.t === 'even' || w.t === 'shuffle') return { t: w.t };
  if (w.t === 'lock') return { t: 'lock', on: w.on === true };
  if (w.t !== 'set' || !w.to || typeof w.to !== 'object') return null;
  const { teams, size, together } = w.to;
  return { t: 'set', to: { ...(count(teams) ? { teams } : {}), ...(count(size) || Array.isArray(size) ? { size } : {}), ...(typeof together === 'boolean' ? { together } : {}) } };
}
