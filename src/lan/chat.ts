import type { Room } from './room';

export interface Line {
  /** The seat of who said it, and what that player was called then. The seat may be somebody else's by now. */
  from: number;
  name: string;
  /** As it was typed. Others can type anything, so put it on the page with `textContent` and never as HTML. */
  text: string;
  /** Which of the `quick` ones it is, or ''. */
  quick: string;
  /** The channel it was said to, or '' if it was for everybody in the room. */
  channel: string;
  own: boolean;
  /** When it came, as `Date.now()`. */
  at: number;
}
/** What became of a line: `soon` is too many in a short time, `nowhere` a line to the own channel without one. */
export type Said = 'ok' | 'empty' | 'soon' | 'nowhere' | 'over';

interface Text { t: 'line'; id: string; text: string; quick?: string; channel?: string }
/** Between two devices. `me` tells a player from the one who had the seat before. */
type Word = Text | { t: 'hi' | 'at' | 'back'; me: string; channel: string } | { t: 'bye' };
interface Other { me: string; channel: string }
interface Bucket { left: number; at: number }

const LONGEST = 120;
/** So many lines at once, and then one more after so many milliseconds. */
const BURST = 5;
const EVERY = 1500;
/** A new host takes up to 15 seconds. What was said in this time is said again to it, and to whoever comes back. */
const AGAIN = 30000;
/** Others are cut off later than they stop by themselves, because after a new host much comes at once. */
const PATIENCE = BURST + AGAIN / EVERY + 5;
const KEPT = 100;
const tidy = (channel: unknown) => String(channel ?? '').slice(0, 40);
/** One line without what could turn the text around it over or pile up over other lines. Emoji stay whole. */
const clean = (text: unknown): string => {
  const s = String(text ?? '').slice(0, LONGEST * 20).replace(/[\s\p{Cc}]+/gu, ' ').replace(/[\p{Cs}\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/gu, '').replace(/(\p{M}{4})\p{M}+/gu, '$1').trim();
  return /[^\p{C}\p{Z}\p{M}]/u.test(s) ? Array.from(s).slice(0, LONGEST).join('').trim() : '';
};
function take(b: Bucket, most: number): boolean {
  const now = performance.now();
  b.left = Math.min(most, b.left + (now - b.at) / EVERY);
  b.at = now;
  if (b.left < 1) return false;
  b.left--;
  return true;
}

/**
 * Players in one room who write to each other, everybody or only those in the own channel. It goes the
 * way of `Room.say`, by way of the host and over no server, and nothing is lost when another one becomes the host.
 * Nothing is kept: the lines are gone with this object.
 *
 * A line for a channel is only sent to those in it, but the device of the host passes it on.
 */
export class Chat {
  /** How many letters a line can have. The rest is cut off. */
  static readonly LONGEST = LONGEST;
  private all: Line[] = [];
  private others = new Map<number, Other>();
  private blocked = new Set<number>();
  /** What was said lately, and to whom. */
  private recent: { at: number; to: number[]; word: Text }[] = [];
  private seen = new Set<string>();
  private own: Bucket = { left: BURST, at: performance.now() };
  private buckets = new Map<number, Bucket>();
  private at: string;
  private readonly id = Math.random().toString(36).slice(2, 10);
  private n = 0;
  private over = false;
  private quicks: Map<string, string>;
  private listeners = { line: new Set<(line: Line) => void>(), change: new Set<() => void>() };
  private unhost: () => void;

  /**
   * Make it as soon as there is a room; what was said before does not come. `quick` are lines to say with one
   * press, by a name of their own. Everybody reads them in the words of the own device, so in the own language.
   */
  constructor(private room: Room, { channel = 'all', quick = {} }: { channel?: string; quick?: Record<string, string> } = {}) {
    this.at = tidy(channel);
    this.quicks = new Map(Object.entries(quick));
    const off = [room.on('host', () => this.tell('back')), room.on('link', (up) => { if (up) this.back(); })];
    this.unhost = () => { for (const f of off) f(); };
    room.answer('chat', { heard: (from, word) => this.hear(from, word), over: () => this.close() });
    if (room.closed) this.close(); else this.tell('hi');
  }

  /** Where this player is, for lines that are not for everybody. '' is nowhere. For a `Voice` as well, set both. */
  get channel(): string { return this.at; }
  set channel(name: string) {
    const to = tidy(name);
    if (this.over || to === this.at) return;
    this.at = to;
    this.tell('at');
    this.changed();
  }
  /** What was said since this was made, the oldest first, the last 100 at most. */
  get lines(): readonly Line[] { return this.all; }

  /** To everybody in the room, or with `channel` only to those in the own one. The own line is there at once. */
  say(text: string, how: { channel?: boolean } = {}): Said { return this.send(clean(text), '', !!how.channel); }
  /** One of the `quick` lines, by its name. */
  quick(name: string, how: { channel?: boolean } = {}): Said { return this.send(clean(this.quicks.get(name)), name, !!how.channel); }

  /** Whether nothing of this player is shown here. */
  muted(id: number): boolean { return this.blocked.has(id); }
  /** Shows nothing of one player any more, only on this device, and takes away what is there. The player does not learn of it. It is forgotten when the player leaves. */
  mute(id: number, on = true): void {
    if (id === this.room.me || on === this.blocked.has(id)) return;
    if (on) { this.blocked.add(id); this.all = this.all.filter((l) => l.from !== id); } else this.blocked.delete(id);
    this.changed();
  }

  /** `line` runs for each new one, the own ones too, `change` whenever anything here is different. Returns what stops it again. */
  on(what: 'line', fn: (line: Line) => void): () => void;
  on(what: 'change', fn: () => void): () => void;
  on(what: 'line' | 'change', fn: (line: Line) => void): () => void { const set: Set<(line: Line) => void> = this.listeners[what]; set.add(fn); return () => set.delete(fn); }
  /** Leaves the chat, but not the room. `lines` stay. Leaving the room does it by itself. */
  close(): void {
    if (this.over) return;
    this.room.call('chat', { t: 'bye' } satisfies Word);
    this.over = true;
    this.unhost();
    this.room.answer('chat', null);
    this.changed();
    for (const set of Object.values(this.listeners)) set.clear();
  }

  private changed(): void { for (const fn of [...this.listeners.change]) fn(); }
  private tell(t: 'hi' | 'at' | 'back', to?: number): void { this.room.call('chat', { t, me: this.room.self, channel: this.at } satisfies Word, to); }

  /** Back in the room: asks for what the others said meanwhile, and says again what did not get to them. */
  private back(): void {
    this.tell('back');
    for (const r of this.recent) if (performance.now() - r.at < AGAIN) for (const id of r.to) this.room.call('chat', r.word, id);
  }
  private send(text: string, quick: string, near: boolean): Said {
    if (this.over) return 'over';
    if (!text) return 'empty';
    if (near && !this.at) return 'nowhere';
    if (!take(this.own, BURST)) return 'soon';
    const word: Text = { t: 'line', id: `${this.id}${++this.n}`, text, ...(quick ? { quick } : {}), ...(near ? { channel: this.at } : {}) };
    const to = this.room.seats.map((s) => s.id).filter((id) => id !== this.room.me && (!near || this.others.get(id)?.channel === this.at));
    this.recent = [...this.recent.filter((r) => performance.now() - r.at < AGAIN), { at: performance.now(), to, word }];
    if (near) for (const id of to) this.room.call('chat', word, id); else this.room.call('chat', word);
    this.add(this.room.me, word);
    return 'ok';
  }
  private add(from: number, w: Text): void {
    const line: Line = { from, name: this.room.seats.find((s) => s.id === from)?.name ?? '', text: w.text, quick: w.quick ?? '', channel: w.channel ?? '', own: from === this.room.me, at: Date.now() };
    this.all = [...this.all, line].slice(-KEPT);
    for (const fn of [...this.listeners.line]) fn(line);
    this.changed();
  }

  /** Others can send anything. */
  private hear(from: number, w: Word): void {
    if (this.over || !w || from === this.room.me || !this.room.seats.some((s) => s.id === from)) return;
    if (w.t === 'bye') { const o = this.others.get(from); if (o) o.channel = ''; }
    else if (w.t === 'line') this.read(from, w);
    else if (w.t === 'hi' || w.t === 'at' || w.t === 'back') {
      const me = String(w.me).slice(0, 20);
      const was = this.others.get(from);
      // Somebody else has the seat now.
      if (was && was.me !== me) { this.buckets.delete(from); if (this.blocked.delete(from)) this.changed(); }
      this.others.set(from, { me, channel: tidy(w.channel) });
      if (w.t !== 'at') this.tell('at', from);
      // One who has another host now, or was away, may have missed something. What it has already it knows by its id.
      if (w.t === 'back') for (const r of this.recent) if (performance.now() - r.at < AGAIN && r.to.includes(from)) this.room.call('chat', r.word, from);
    }
  }
  private read(from: number, w: Text): void {
    const id = `${from}:${String(w.id).slice(0, 24)}`;
    if (this.blocked.has(from) || this.seen.has(id)) return;
    const channel = tidy(w.channel);
    if (channel && channel !== this.at) return;
    let b = this.buckets.get(from);
    if (!b) this.buckets.set(from, (b = { left: PATIENCE, at: performance.now() }));
    if (!take(b, PATIENCE)) return;
    this.seen.add(id);
    if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value!);
    const quick = typeof w.quick === 'string' && this.quicks.has(w.quick) ? w.quick : '';
    const text = clean(quick ? this.quicks.get(quick) : w.text);
    if (text) this.add(from, { ...w, text, quick, channel });
  }
}
