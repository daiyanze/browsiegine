import { ahead, blend, carry, copy, diff, patch, type Plain, type Smooth, swap } from './patch';
import type { Room } from './room';

export interface Rules<S, I> extends Smooth {
  /** What this player does in this step. Runs on every device. */
  read: () => I;
  /** One step of the rules, by seat. A seat without an entry has no player, or one who is not answering. Only runs on the host. */
  step: (inputs: Record<number, I>) => void;
  /** Everything that is needed to draw. Only runs on the host. Plain data without NaN or Infinity. */
  save: () => S;
  /** What happened and is not in the state, for sounds and sparks. On a guest it runs when the picture gets there. */
  told?: (what: any) => void;
  /** Guests can send anything. Returns what the rules may take, or null. */
  check?: (input: any) => I | null;
  /** What goes on when an input is late: the last one, without what must only count once, such as a jump. */
  hold?: (input: I) => I;
  /** Others may come in while the match is on. */
  late?: boolean;
  /** Steps from one state that is sent to the next. 1 unless said otherwise; more sends less, and shows it later. */
  every?: number;
  /** For a guest whose own player is to move at once, and not only when the host has answered. */
  own?: Own<S, I>;
}

/**
 * A guest works out ahead what its own player does. The host still decides: when its answer differs,
 * the player glides over to where the host has it.
 */
export interface Own<S, I> {
  /** What belongs to the player in this seat, as an object inside the state. Nothing while there is none. */
  of: (state: S, seat: number) => any;
  /**
   * One step of the rules for `mine` alone, the same that `step` does with it. Changes `mine` and
   * nothing else, and runs several times for one input, so no sounds in here. `state` is the newest there is.
   */
  move: (mine: any, input: I, state: S) => void;
}

/** `done` is the last input that was used, `spare` the fewest that were left over in the last `seen` steps. */
interface Line { queue: [number, any][]; last: unknown; got: number; dry: number; ack: number; done: number; spare: number; seen: number }

/** Steps for which a late input goes on, and inputs that may wait before some are left out. */
const HOLD = 15;
const QUEUE = 3;
/** Steps for which old states are kept, to build on. */
const KEPT = 120;
/** Steps over which a guest looks at how late states are, and how far its picture goes on without the next one. */
const LOOK = 60;
const REACH = 4;
/** Text up to this many bytes fits into one packet as it is. Packing it would only take time. */
const SMALL = 1000;
/** Inputs without an answer after which the own player waits, too. */
const AHEAD = 30;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The first byte says whether the rest is packed. What is small goes out at once, without a promise in between. */
function squeeze(text: string, send: (data: ArrayBuffer) => void): void {
  const mark = (packed: number, data: Uint8Array) => { const out = new Uint8Array(data.length + 1); out[0] = packed; out.set(data, 1); send(out.buffer); };
  const raw = new TextEncoder().encode(text);
  if (raw.length <= SMALL) mark(0, raw);
  else void new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer().then((data) => mark(1, new Uint8Array(data)));
}
function unfold(data: ArrayBuffer, take: (text: string) => void): void {
  const rest = data.slice(1);
  if (!new Uint8Array(data)[0]) take(new TextDecoder().decode(rest));
  else void new Response(new Blob([rest]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text().then(take).catch(() => {});
}

/**
 * One round that everybody in a room plays. The host runs the rules. Guests send what they do and
 * draw the newest that the host has said. Where the next state is not there yet, what moves goes on
 * for a moment, and glides over when it went another way. Their own player goes ahead, see `own`.
 * Call `step` in every step of the loop, on every device, and draw `state`.
 */
export class Match<S, I> {
  private lines = new Map<number, Line>();
  /** What was sent, or has come in, by its step. */
  private states = new Map<number, Plain>();
  private now = 0;
  /** Guests: where the picture is, in steps of the host. */
  private head = -1;
  private pace = 1;
  private newest = -1;
  private at = 0;
  /** Guests: what is left of the way from where the picture went on to, to where things really are. */
  private drift: { from: Plain; to: Plain; k: number } | null = null;
  /** Guests: the step that was drawn last, and the newest state at that time. */
  private drawn = -1;
  private knew = -1;
  /** Guests: how far the newest state was ahead of the own steps, for the last `LOOK` of them. */
  private leads: number[] = [];
  /** Guests with `own`: inputs without an answer, and the last of them that the newest state has in it. */
  private open: [number, I | null][] = [];
  private done = 0;
  private based = -1;
  /** The own player after the last step and the one before, and what is left of the way over to it. */
  private mine: Plain = null;
  private was: Plain = null;
  private slip: { from: Plain; to: Plain; k: number } | null = null;
  private events: [number, unknown][] = [];
  private sent: [number, unknown][] = [];
  private every: number;
  /** Tells this match from the one before in the same room. */
  private round: number;

  constructor(readonly room: Room, private rules: Rules<S, I>, round = 0) {
    this.every = rules.every ?? 1;
    this.round = round;
    room.attend((from, note) => (room.host ? this.fromGuest(from, note) : this.fromHost(note)));
    if (room.host && !rules.late) void room.lock();
  }

  /** What to draw. `between` is how far the loop is into its next step. Nothing until the first state is there. */
  state(between = 0): S | null {
    if (this.room.host) return this.rules.save();
    if (this.head < 0) return null;
    const s = this.picture(between);
    const old = this.mine && this.rules.own!.of(s, this.room.me);
    return old ? (swap(s as Plain, old, this.mineAt(between)) as S) : s;
  }
  private picture(between: number): S {
    // Something new came in after the picture had gone on without it: it glides over from there.
    if (this.knew >= 0 && this.knew !== this.newest && this.drawn > this.knew) {
      const was = this.stateAt(this.drawn, this.knew);
      this.drift = { from: this.drift ? carry(was, this.drift.from, this.drift.to, this.drift.k, this.rules) : was, to: this.stateAt(this.drawn, this.newest), k: 1 };
    }
    this.knew = this.newest;
    this.drawn = this.head + between * this.pace;
    const s = this.stateAt(this.drawn, this.newest);
    return (this.drift ? carry(s, this.drift.from, this.drift.to, this.drift.k, this.rules) : s) as S;
  }
  /** The state at a step, or in between, or a little after the newest one, as if nothing after `last` was there. */
  private stateAt(t: number, last: number): Plain {
    if (t > last) {
      const [c, b, a] = [...this.states.keys()].filter((k) => k <= last).sort((x, y) => y - x);
      const s = this.states.get(c)!;
      return a === undefined || c - a > 12 ? s : ahead(s, this.states.get(b)!, this.states.get(a)!, c - b, b - a, Math.min(REACH, t - c), this.rules);
    }
    let [lo, hi] = [-1, Infinity];
    for (const k of this.states.keys()) { if (k <= t && k > lo) lo = k; if (k > t && k < hi) hi = k; }
    if (lo < 0) return this.states.get(hi)!;
    if (hi === Infinity) return this.states.get(lo)!;
    return blend(this.states.get(lo), this.states.get(hi), (t - lo) / (hi - lo), this.rules);
  }
  /** Guests: nothing has come from the host for a second. It may be looking at something else. */
  get waiting(): boolean { return !this.room.host && performance.now() - this.at > 1000; }

  step(): void { if (this.room.closed) return; if (this.room.host) this.lead(); else this.follow(); }

  /** Only the host: goes to `told` on every device. */
  tell(what: unknown): void {
    for (const s of this.room.seats) if (s.id) this.room.send(s.id, { k: 'tell', r: this.round, at: this.now, d: copy(what) });
    this.rules.told?.(what);
  }
  /** The room stays, for another round. */
  end(): void { this.room.attend(null); }

  // ---- host ----
  private lead(): void {
    const inputs: Record<number, I> = { [this.room.me]: this.rules.read() };
    for (const id of [...this.lines.keys()]) if (!this.room.seats.some((s) => s.id === id)) this.lines.delete(id);
    for (const [id, l] of this.lines) {
      // Too many waiting: those that say the same as the next one are not missed.
      while (l.queue.length > QUEUE && (l.queue.length > 12 || this.idle(l))) l.queue.shift();
      // Some that are left over in every step only make all that follow late.
      if (l.seen >= 60) { if (l.spare && this.idle(l)) l.queue.shift(); l.seen = 0; l.spare = Infinity; }
      if (l.queue.length) { const [n, input] = l.queue.shift()!; l.last = input; l.done = n; l.dry = 0; inputs[id] = input; }
      else if (l.last !== undefined && l.dry++ < HOLD) inputs[id] = this.rules.hold ? this.rules.hold(l.last as I) : (l.last as I);
      l.seen++;
      l.spare = Math.min(l.spare, l.queue.length);
    }
    this.now++;
    this.rules.step(inputs);
    if (this.now % this.every === 0) this.publish();
  }
  /** Whether nobody misses the next input: the one after it says the same, or it has nothing that counts once. */
  private idle({ queue: [a, b] }: Line): boolean {
    return !!b && (same(a[1], b[1]) || (!!this.rules.hold && same(a[1], this.rules.hold(a[1]))));
  }
  private publish(): void {
    const guests = this.room.seats.filter((s) => s.id);
    if (!guests.length) return;
    const now = copy(this.rules.save());
    this.states.set(this.now, now);
    this.states.delete(this.now - Math.ceil(KEPT / this.every) * this.every);
    // Most guests know the same state, so there is little to work out more than once.
    const by = new Map<number, number[]>();
    for (const { id } of guests) {
      const ack = this.lines.get(id)?.ack ?? 0;
      const base = this.states.has(ack) ? ack : 0;
      by.set(base, [...(by.get(base) ?? []), id]);
    }
    const i = this.rules.own && Object.fromEntries([...this.lines].map(([id, l]) => [id, l.done]));
    for (const [base, ids] of by) {
      const text = JSON.stringify({ r: this.round, n: this.now, b: base, i, d: base ? diff(this.states.get(base), now) : now });
      squeeze(text, (data) => { for (const id of ids) this.room.send(id, data, true); });
    }
  }
  private legal(input: any): I | null { return this.rules.check ? this.rules.check(input) : input ?? null; }
  private fromGuest(from: number, m: { k: string; [key: string]: unknown } | ArrayBuffer): void {
    if (m instanceof ArrayBuffer || m.k !== 'do' || m.r !== this.round || !Array.isArray(m.i)) return;
    let l = this.lines.get(from);
    if (!l) this.lines.set(from, (l = { queue: [], last: undefined, got: 0, dry: 0, ack: 0, done: 0, spare: Infinity, seen: 0 }));
    const n = Number(m.n);
    if (!Number.isSafeInteger(n)) return;
    if (Number(m.a) > l.ack) l.ack = Number(m.a);
    // Each message repeats the last few inputs, in case one got lost.
    const all = m.i.slice(0, 4);
    for (let i = all.length - 1; i >= 0; i--) if (n - i > l.got) {
      l.got = n - i;
      const input = this.legal(all[i]);
      if (input !== null && input !== undefined) l.queue.push([n - i, input]);
      // Its guest need not wait for an answer to what is not taken.
      else if (l.queue.length) l.queue[l.queue.length - 1][0] = n - i; else l.done = n - i;
      // The host may be looking at something else for a long time.
      if (l.queue.length > 60) l.queue.shift();
    }
  }

  // ---- guest ----
  private follow(): void {
    this.now++;
    const input = this.rules.read();
    this.sent = [[this.now, copy(input)] as [number, unknown], ...this.sent].slice(0, 4);
    this.room.send(0, { k: 'do', r: this.round, n: this.now, a: Math.max(0, this.newest), i: this.sent.map((s) => s[1]) }, true);
    if (this.rules.own) this.guess(this.legal(this.sent[0][1]));
    if (this.newest < 0) return;
    if (this.drift && (this.drift.k *= 0.7) < 0.02) this.drift = null;
    this.leads.push(this.newest - this.now);
    if (this.leads.length > LOOK) this.leads.shift();
    const goal = this.goal();
    const off = goal - this.head - 1;
    // A little faster or slower gets it there without a jump.
    if (this.head < 0 || Math.abs(off) > 30) { this.head = Math.max(0, goal); this.pace = 1; this.leads = []; this.drift = null; this.knew = -1; }
    else {
      this.pace = Math.max(0, Math.min(this.newest + REACH - this.head, 1 + Math.max(-0.2, Math.min(1, off * (off > 1 ? 0.2 : 0.1)))));
      this.head += this.pace;
    }
    while (this.events.length && this.events[0][0] <= this.head) this.rules.told?.(this.events.shift()![1]);
    // The host may still build on a state that the picture has passed.
    for (const k of this.states.keys()) if (k < this.newest - KEPT) this.states.delete(k);
  }
  /**
   * Where the picture should be: at the newest state, going by when they usually came in the last
   * second. The later ones are made up for by going on without them.
   */
  private goal(): number {
    const usual = [...this.leads].sort((a, b) => a - b)[Math.floor(this.leads.length * 0.4)];
    // After a long frame, here or at the host, some steps are left out, and all states come sooner or later from then on.
    const [soon, late] = [this.leads.slice(-8), this.leads.slice(-12)];
    if (soon.length === 8 && Math.min(...soon) > usual + 1) { this.leads = soon; return this.goal(); }
    if (late.length === 12 && Math.max(...late) < usual - 1) { this.leads = late; return this.goal(); }
    return this.now + usual;
  }

  /** Takes the own player one step on, and starts again from the host's word when there is a new one. */
  private guess(input: I | null): void {
    const { of, move } = this.rules.own!;
    const s = this.states.get(this.newest) as S | undefined;
    const base = s && of(s, this.room.me);
    if (this.based !== this.newest) {
      this.based = this.newest;
      this.open = this.open.filter(([n]) => n > this.done);
      const seen = this.mine && this.mineAt(1);
      this.mine = base ? structuredClone(base) : null;
      if (this.mine) for (const [, i] of this.open.slice(0, AHEAD)) if (i !== null) move(this.mine, i, s!);
      this.slip = seen && this.mine ? { from: seen, to: structuredClone(this.mine), k: 1 } : null;
    }
    if (this.slip && (this.slip.k *= 0.85) < 0.01) this.slip = null;
    // The host may be looking at something else for a long time.
    if (this.open.length > 200) this.open.shift();
    this.open.push([this.now, input]);
    this.was = this.mine;
    if (!this.mine || input === null || this.open.length > AHEAD) return;
    this.mine = structuredClone(this.mine);
    move(this.mine, input, s!);
  }
  private mineAt(between: number): Plain {
    const at = blend(this.was, this.mine, between, this.rules);
    return this.slip ? carry(at, this.slip.from, this.slip.to, this.slip.k, this.rules) : at;
  }

  private fromHost(m: { k: string; [key: string]: unknown } | ArrayBuffer): void {
    if (!(m instanceof ArrayBuffer)) {
      if (m.k === 'tell' && m.r === this.round) this.events.push([Number(m.at), m.d]);
      return;
    }
    unfold(m, (text) => {
      let s: { r: number; n: number; b: number; d: Plain; i?: Record<number, number> };
      try { s = JSON.parse(text); } catch { return; }
      if (s.r !== this.round || (s.b && !this.states.has(s.b))) return;
      this.at = performance.now();
      this.states.set(s.n, s.b ? patch(this.states.get(s.b), s.d) : s.d);
      if (s.n > this.newest) { this.newest = s.n; this.done = s.i?.[this.room.me] ?? 0; }
    });
  }
}
