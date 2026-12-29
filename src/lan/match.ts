import { blend, copy, diff, patch, type Plain, type Smooth } from './patch';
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
  /** Steps from one state that is sent to the next. */
  every?: number;
}

interface Line { queue: any[]; last: unknown; got: number; dry: number; ack: number }

/** Steps for which a late input goes on, and inputs that may wait before some are left out. */
const HOLD = 15;
const QUEUE = 3;
const KEPT = 40;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function squeeze(text: string): Promise<ArrayBuffer> {
  return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
}
async function unfold(data: ArrayBuffer): Promise<string> {
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

/**
 * One round that everybody in a room plays. The host runs the rules. Guests send what they do and
 * draw what the host says, a tenth of a second later, so that they never have to guess.
 * Call `step` in every step of the loop, on every device, and draw `state`.
 */
export class Match<S, I> {
  private lines = new Map<number, Line>();
  /** What was sent, or has come in, by its step. */
  private states = new Map<number, Plain>();
  private now = 0;
  /** Guests: where the picture is, in steps of the host. */
  private head = -1;
  private newest = -1;
  private at = 0;
  private events: [number, unknown][] = [];
  private sent: [number, unknown][] = [];
  private every: number;
  /** Tells this match from the one before in the same room. */
  private round: number;

  constructor(readonly room: Room, private rules: Rules<S, I>, round = 0) {
    this.every = rules.every ?? 3;
    this.round = round;
    room.attend((from, note) => (room.host ? this.fromGuest(from, note) : this.fromHost(note)));
    if (room.host && !rules.late) void room.lock();
  }

  /** What to draw. `between` is how far the loop is into its next step. Nothing until the first state is there. */
  state(between = 0): S | null {
    if (this.room.host) return this.rules.save();
    if (this.head < 0) return null;
    const t = this.head + between;
    let [lo, hi] = [-1, Infinity];
    for (const k of this.states.keys()) { if (k <= t && k > lo) lo = k; if (k > t && k < hi) hi = k; }
    if (lo < 0) return this.states.get(hi) as S;
    if (hi === Infinity) return this.states.get(lo) as S;
    return blend(this.states.get(lo), this.states.get(hi), (t - lo) / (hi - lo), this.rules) as S;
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
      while (l.queue.length > QUEUE && (l.queue.length > 12 || same(l.queue[0], l.queue[1]))) l.queue.shift();
      if (l.queue.length) { l.last = l.queue.shift(); l.dry = 0; inputs[id] = l.last as I; }
      else if (l.last !== undefined && l.dry++ < HOLD) inputs[id] = this.rules.hold ? this.rules.hold(l.last as I) : (l.last as I);
    }
    this.now++;
    this.rules.step(inputs);
    if (this.now % this.every === 0) this.publish();
  }
  private publish(): void {
    const guests = this.room.seats.filter((s) => s.id);
    if (!guests.length) return;
    const now = copy(this.rules.save());
    this.states.set(this.now, now);
    this.states.delete(this.now - KEPT * this.every);
    // Most guests know the same state, so there is little to work out more than once.
    const by = new Map<number, number[]>();
    for (const { id } of guests) {
      const ack = this.lines.get(id)?.ack ?? 0;
      const base = this.states.has(ack) ? ack : 0;
      by.set(base, [...(by.get(base) ?? []), id]);
    }
    for (const [base, ids] of by) {
      const text = JSON.stringify({ r: this.round, n: this.now, b: base, d: base ? diff(this.states.get(base), now) : now });
      void squeeze(text).then((data) => { for (const id of ids) this.room.send(id, data, true); });
    }
  }
  private fromGuest(from: number, m: { k: string; [key: string]: unknown } | ArrayBuffer): void {
    if (m instanceof ArrayBuffer || m.k !== 'do' || m.r !== this.round || !Array.isArray(m.i)) return;
    let l = this.lines.get(from);
    if (!l) this.lines.set(from, (l = { queue: [], last: undefined, got: 0, dry: 0, ack: 0 }));
    const n = Number(m.n);
    if (!Number.isSafeInteger(n)) return;
    if (Number(m.a) > l.ack) l.ack = Number(m.a);
    // Each message repeats the last few inputs, in case one got lost.
    const all = m.i.slice(0, 4);
    for (let i = all.length - 1; i >= 0; i--) if (n - i > l.got) {
      l.got = n - i;
      const input = this.rules.check ? this.rules.check(all[i]) : all[i];
      if (input !== null && input !== undefined) l.queue.push(input);
      // The host may be looking at something else for a long time.
      if (l.queue.length > 60) l.queue.shift();
    }
  }

  // ---- guest ----
  private follow(): void {
    this.now++;
    this.sent = [[this.now, copy(this.rules.read())] as [number, unknown], ...this.sent].slice(0, 4);
    this.room.send(0, { k: 'do', r: this.round, n: this.now, a: Math.max(0, this.newest), i: this.sent.map((s) => s[1]) }, true);
    if (this.newest < 0) return;
    // Two states behind the newest. A little faster or slower keeps it there without a jump.
    const off = this.newest - 2 * this.every - this.head;
    if (this.head < 0 || Math.abs(off) > 30) this.head = Math.max(0, this.newest - 2 * this.every);
    else this.head = Math.max(this.head, Math.min(this.newest, this.head + 1 + Math.max(-0.2, Math.min(0.2, off * 0.03))));
    while (this.events.length && this.events[0][0] <= this.head) this.rules.told?.(this.events.shift()![1]);
    const old = [...this.states.keys()].filter((k) => k < this.head).sort((a, b) => b - a);
    // The host may still build on a state that the picture has passed.
    for (const k of old.slice(KEPT)) this.states.delete(k);
  }
  private fromHost(m: { k: string; [key: string]: unknown } | ArrayBuffer): void {
    if (!(m instanceof ArrayBuffer)) {
      if (m.k === 'tell' && m.r === this.round) this.events.push([Number(m.at), m.d]);
      return;
    }
    void unfold(m).then((text) => {
      const s = JSON.parse(text) as { r: number; n: number; b: number; d: Plain };
      if (s.r !== this.round || (s.b && !this.states.has(s.b))) return;
      this.at = performance.now();
      this.states.set(s.n, s.b ? patch(this.states.get(s.b), s.d) : s.d);
      if (s.n > this.newest) this.newest = s.n;
    }).catch(() => {});
  }
}
