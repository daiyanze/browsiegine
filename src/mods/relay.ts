// A room for a game that runs in a `ModFrame`. The connections stay with the page, and the frame only gets what a
// `Match` needs: it can say how the round stands and what a player does, and nothing else to anybody.
import type { MatchRoom } from '../lan/match';
import type { Ended, Room, Seat } from '../lan/room';
import type { Door } from './door';
import type { ModFrame } from './frame';

interface Now { me: number; lead: number; seats: readonly Seat[]; closed: boolean; linked: boolean; round: number | null }
type Down = { now: Now } & ({ k: 'here' | 'seats' | 'swap' | 'host' } | { k: 'link'; up: boolean } | { k: 'ended'; how: Ended } | { k: 'fresh'; id: number } | { k: 'note'; from: number; note: any });
type Up = { k: 'hello' } | { k: 'lock'; on: boolean } | { k: 'attend'; on: boolean; swaps: boolean; round: number | null } | { k: 'send'; to: number; note: any; fast: boolean };

/** On the page, right after the frame was made: the game in it can play in this room. It ends with the frame, or with what this returns. */
export function shareRoom(frame: ModFrame, room: Room): () => void {
  let on = false, done = false;
  const tell = (m: object) => frame.post({ syndroo: 'room', now: { me: room.me, lead: room.lead, seats: room.seats, closed: room.closed, linked: room.linked, round: room.round } satisfies Now, ...m });
  const off = [
    room.on('seats', () => tell({ k: 'seats' })), room.on('host', () => tell({ k: 'host' })),
    room.on('link', (up) => tell({ k: 'link', up })), room.on('ended', (how) => tell({ k: 'ended', how })),
  ];
  const stop = () => {
    if (done) return;
    done = true;
    for (const f of off) f();
    if (on) room.attend(null);
    frame.onRoom = null;
  };
  // A mod may speak here as well as the game.
  frame.onRoom = (raw) => {
    if (!raw) return stop();
    const m = raw as Up;
    if (m.k === 'hello') tell({ k: 'here' });
    else if (m.k === 'lock') void room.lock(m.on !== false).catch(() => {});
    else if (m.k === 'attend') {
      on = m.on === true;
      const round = Number.isSafeInteger(m.round) ? m.round : null;
      room.attend(on ? (from, note) => tell({ k: 'note', from, note }) : null, on && m.swaps ? () => tell({ k: 'swap' }) : null, on && round !== null ? { round, fresh: (id) => tell({ k: 'fresh', id }) } : null);
    } else if (m.k === 'send' && on && Number.isInteger(m.to) && (m.note instanceof ArrayBuffer || m.note?.k === 'do' || m.note?.k === 'tell')) {
      try { room.send(m.to, m.note, m.fast === true); } catch { /* Something that cannot be sent. */ }
    }
  };
  return stop;
}

interface Heard { seats: () => void; host: (id: number) => void; link: (up: boolean) => void; ended: (how: Ended) => void }
/** The room of the page, as the game in the frame sees it. For `Match`, and to show who is there. */
export class FrameRoom implements MatchRoom {
  private listeners: { [K in keyof Heard]: Set<Heard[K]> } = { seats: new Set(), host: new Set(), link: new Set(), ended: new Set() };
  private notes: ((from: number, note: any) => void) | null = null;
  private swap: (() => void) | null = null;
  private fresh: ((id: number) => void) | null = null;

  /** @internal */
  constructor(private now: Now) {
    addEventListener('message', (e) => { if (e.source === parent && e.data?.syndroo === 'room') this.hear(e.data); });
  }
  get me(): number { return this.now.me; }
  get lead(): number { return this.now.lead; }
  get host(): boolean { return this.now.lead === this.now.me; }
  get seats(): readonly Seat[] { return this.now.seats; }
  get closed(): boolean { return this.now.closed; }
  get linked(): boolean { return this.now.linked; }
  get round(): number | null { return this.now.round; }
  /** Returns what stops the listening again. */
  on<K extends keyof Heard>(what: K, fn: Heard[K]): () => void { this.listeners[what].add(fn); return () => this.listeners[what].delete(fn); }
  async lock(on = true): Promise<void> { up({ k: 'lock', on }); }
  /** @internal */
  send(to: number, note: any, fast = false): void { up({ k: 'send', to, note, fast }); }
  /** @internal */
  attend(fn: typeof this.notes, swap: typeof this.swap = null, how: { round: number; fresh: (id: number) => void } | null = null): void {
    this.notes = fn; this.swap = swap; this.fresh = how?.fresh ?? null;
    up({ k: 'attend', on: !!fn, swaps: !!swap, round: how?.round ?? null });
  }
  private hear(m: Down): void {
    this.now = m.now;
    if (m.k === 'note') this.notes?.(m.from, m.note);
    else if (m.k === 'swap') this.swap?.();
    else if (m.k === 'fresh') this.fresh?.(m.id);
    else if (m.k === 'seats') for (const f of [...this.listeners.seats]) f();
    else if (m.k === 'host') for (const f of [...this.listeners.host]) f(m.now.lead);
    else if (m.k === 'link') for (const f of [...this.listeners.link]) f(m.up);
    else if (m.k === 'ended') for (const f of [...this.listeners.ended]) f(m.how);
  }
}
const up = (m: Up): void => parent.postMessage({ syndroo: 'room', m }, '*');

/** In the frame: the room that the page has given with `shareRoom`. Without one it never comes, so let `data` say whether to ask. */
export function sharedRoom(_door: Door<any>): Promise<FrameRoom> {
  return new Promise((yes) => {
    const first = (e: MessageEvent) => {
      if (e.source !== parent || e.data?.syndroo !== 'room' || e.data.k !== 'here') return;
      removeEventListener('message', first);
      yes(new FrameRoom(e.data.now));
    };
    addEventListener('message', first);
    up({ k: 'hello' });
  });
}
