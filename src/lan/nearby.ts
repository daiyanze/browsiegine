// Rooms that others in the same network can see without a code: `Beacon` puts one up, `Nearby` lists them. How the devices
// hear of each other is up to the `Around` that the game brings. The code is still what people come in with.
import { type Around, type Blind, bytes } from './around';
import { tidy } from './meet';
import { clean, type Hearer, type Part, type Seat } from './room';

/** What a room says of itself. */
export interface Sign {
  game: string; version: string | number;
  /** How many can play. */
  most: number;
  /** One more with each new host, so that the last one counts. */
  term: number;
  /** Whether it is to be seen: not while nobody would find the door. */
  door: boolean;
}
/** What a `Beacon` needs of its room: a `Room`, a `ServerRoom`, or what a game brings that has a room of its own. */
export interface ShownRoom {
  /** The same on all devices of the room, whoever is the host. */
  readonly id: string;
  readonly code: string;
  readonly host: boolean;
  readonly lead: number;
  readonly locked: boolean;
  readonly closed: boolean;
  /** The number of the match that is on, or null. */
  readonly round?: number | null;
  readonly seats: readonly Pick<Seat, 'id' | 'name'>[];
  readonly sign: Sign;
  /** Calls `heard` whenever any of this has changed, and `over` when the room is over. Stops with null. */
  answer(part: Part, by: Hearer | null): void;
}
export interface BeaconAbout {
  /** What the room is called in the list. Without it, the name of the host. */
  name?: string;
  /** Anything small the list is to show as well, such as the map. Plain data, at most 500 bytes as JSON. */
  data?: unknown;
  /** Not in the list for now: people only come in with the code. */
  hidden?: boolean;
}
/** A room in the list. */
export interface Found {
  /** The same as long as the room is there, whoever is the host. `room.id` is the same for those who are in it. */
  id: string;
  /** For `Room.join`. */
  code: string;
  name: string;
  /** How many are in it, and how many can be. */
  people: number; seats: number;
  /** Why one cannot come in at the moment, or ''. The words are those of `LanError`. */
  no: '' | 'full' | 'closed' | 'version';
  /** Whether a match is on. With `late` in its rules one can still come in. */
  playing: boolean;
  /** Whether a server holds it, see `ServerRoom`, so that it stays when everybody has left. */
  served: boolean;
  /** From the `Beacon` of the host, as it came over the network: look at it before you use it. */
  data: unknown;
}
/** On its way. The names are short because there is little room. */
interface Card { g: string; v: string | number; i: string; t: number; /** When it was written, so that of two from one host the later one counts. */ s: number; c: string; n: string; p: number; m: number; l?: 1; r?: 1; b?: 1; d?: unknown }

/**
 * Lets everybody in the same network see this room. Every device makes one as soon as it has a room; only the one
 * who is the host shows anything, so after a change of host the new one does. What is shown follows the room by
 * itself and is gone with it. `close` hides the room while it goes on.
 */
export class Beacon {
  private last: string | null = null;
  private at = 0;
  private over = false;
  private said: BeaconAbout;
  constructor(private room: ShownRoom, private around: Around, about: BeaconAbout = {}) {
    this.said = fits({ ...about });
    room.answer('near', { heard: () => this.look(), over: () => this.close() });
    if (room.closed) this.close(); else this.look();
  }
  /** Both can change while the room is there. Give a new object, as a change inside the old one is not noticed. */
  get data(): unknown { return this.said.data; }
  set data(data: unknown) { this.change({ data }); }
  /** Takes the room out of the list, or puts it back. */
  get hidden(): boolean { return this.said.hidden === true; }
  set hidden(hidden: boolean) { this.change({ hidden }); }
  get name(): string { return clean(this.said.name || this.room.seats.find((s) => s.id === this.room.lead)?.name); }
  set name(name: string) { this.change({ name }); }
  get closed(): boolean { return this.over; }
  close(): void { if (this.over) return; this.over = true; this.room.answer('near', null); this.put(null); }

  private change(to: BeaconAbout): void {
    this.said = fits({ ...this.said, ...to });
    this.look();
  }
  private look(): void {
    if (this.over) return;
    const { room } = this, { game, version, most, term, door } = room.sign;
    const card: Omit<Card, 's'> = { g: game, v: version, i: room.id, t: term, c: room.code, n: this.name, p: room.seats.length, m: most, ...(room.locked && { l: 1 }), ...((room.round ?? null) !== null && { r: 1 }), ...(room.lead < 0 && { b: 1 }), d: this.said.data };
    this.put(!this.hidden && room.host && room.code && door ? card : null);
  }
  private put(card: Omit<Card, 's'> | null): void {
    const text = card && JSON.stringify(card);
    if (text === this.last) return;
    this.last = text;
    this.at = Math.max(this.at + 1, Date.now());
    this.around.show(card && JSON.stringify({ ...card, s: this.at }));
  }
}

/** After so many milliseconds whoever is there has answered, also when much gets lost. */
const FIRST = 3000;

/**
 * The rooms of this game in the same network, for a list to choose from. It looks until `close`. Each room has one
 * place and keeps it, also when it was away for a moment because another one became the host.
 */
export class Nearby {
  private seen = new Map<string, { card: Card; n: number }>();
  private places = new Map<string, number>();
  private count = 0;
  private list: Found[] = [];
  private text = '[]';
  private listeners = new Set<(rooms: readonly Found[]) => void>();
  private stop: (() => void) | null = null;
  private over = false;
  private blind: Blind = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(around: Around, private about: { game: string; version: string | number }) {
    const stop = around.look((from, text) => this.heard(from, text), (no) => { if (this.over || no === this.blind) return; this.blind = no; this.begin(); this.tell(); });
    this.begin();
    if (this.over) stop(); else this.stop = stop;
  }
  private begin(): void {
    clearTimeout(this.timer);
    this.timer = this.blind ? undefined : setTimeout(() => { this.timer = undefined; this.tell(); }, FIRST);
  }
  /** True for the first three seconds. An empty list says nothing before that. */
  get searching(): boolean { return this.timer !== undefined; }
  /** Full ones, those that have begun and those with another version are in it too, see `no`. */
  get rooms(): readonly Found[] { return this.list; }
  /**
   * Why no rooms can be seen: `blocked` if the player or the system does not allow it, `offline` without a network. '' if it
   * works, and also where the program around the game does not know.
   */
  get no(): Blind { return this.blind; }
  /** Runs when a room came, went or changed, and when `no` or `searching` did. Returns what stops it. */
  on(_what: 'change', fn: (rooms: readonly Found[]) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  close(): void { this.over = true; clearTimeout(this.timer); this.timer = undefined; this.stop?.(); this.stop = null; this.listeners.clear(); this.seen.clear(); this.list = []; }

  private heard(from: string, text: string | null): void {
    if (this.over) return;
    const card = text === null ? null : read(text);
    if (card && card.g === this.about.game) this.seen.set(from, { card, n: ++this.count }); else if (!this.seen.delete(from)) return;
    // An old host may still be up for a while. The newest counts.
    const best = new Map<string, { card: Card; n: number }>();
    for (const s of this.seen.values()) { const b = best.get(s.card.i); if (!b || s.card.t > b.card.t || (s.card.t === b.card.t && (s.card.s > b.card.s || (s.card.s === b.card.s && s.n > b.n)))) best.set(s.card.i, s); }
    for (const id of best.keys()) if (!this.places.has(id)) this.places.set(id, this.places.size);
    const list = [...best.values()].sort((a, b) => this.places.get(a.card.i)! - this.places.get(b.card.i)!).map(({ card: c }): Found => ({
      id: c.i, code: c.c, name: c.n, people: c.p, seats: c.m, no: c.v !== this.about.version ? 'version' : c.l ? 'closed' : c.p >= c.m ? 'full' : '', playing: !!c.r, served: !!c.b, data: c.d,
    }));
    const now = JSON.stringify(list);
    if (now === this.text) return;
    this.text = now;
    this.list = list;
    this.tell();
  }
  private tell(): void { for (const fn of [...this.listeners]) fn(this.list); }
}

/** Said at once, also where nobody sees it yet, and not first when this one becomes the host. */
function fits(about: BeaconAbout): BeaconAbout {
  if (bytes(JSON.stringify(about.data) ?? '') > 500) throw new Error('too much for a room in the list');
  return about;
}
const number = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
/** Anybody in the network can show anything, so nothing is taken as it comes. */
function read(text: string): Card | null {
  let c: any;
  try { c = JSON.parse(text); } catch { return null; }
  if (!c || typeof c.g !== 'string' || (typeof c.v !== 'string' && typeof c.v !== 'number') || typeof c.i !== 'string' || !/^[\w-]{1,40}$/.test(c.i)) return null;
  const code = tidy(String(c.c ?? ''));
  if (!code || !number(c.t) || !number(c.p) || !number(c.m)) return null;
  return { g: c.g, v: c.v, i: c.i, t: c.t, s: number(c.s) ? c.s : 0, c: code, n: clean(c.n), p: c.p, m: c.m, ...(c.l && { l: 1 }), ...(c.r && { r: 1 }), ...(c.b && { b: 1 }), d: c.d ?? null };
}
