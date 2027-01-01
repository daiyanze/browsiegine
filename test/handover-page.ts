// Several devices in one page, each with a room and a match of its own. They really connect. What a
// test does to them is done to the lines between them, see `freeze` and `part`.
import { Chat, LanError, Match, type Meet, meetTabs, Room } from '../src/lan';

interface State { t: number; chance: number; all: { id: number; x: number }[] }
export class Device {
  match: Match<State, number> | null = null;
  s: State = { t: 0, chance: 1, all: [] };
  go = 0;
  ended = '';
  hosts: number[] = [];
  told: string[] = [];
  said: string[] = [];
  chat: Chat;
  /** What stands in the chat, with the seat of who wrote it. */
  get lines(): string { return this.chat.lines.map((l) => `${l.from}:${l.text}`).join(); }
  loads = 0;
  asleep = false;
  links: boolean[] = [];
  /** What is done to the way to the door, see `meeting`. */
  gate: Gate;
  held: (() => void)[] = [];
  constructor(readonly room: Room) {
    this.gate = (room as any).about.meet.gate ?? { device: null, off: false, dead: false, lost: [] };
    this.gate.device = this;
    room.on('link', (up) => this.links.push(up));
    this.chat = new Chat(room, { quick: { go: `go ${room.me}` } });
    room.on('ended', (how) => { this.ended = how; });
    room.on('host', (id) => this.hosts.push(id));
    room.on('said', (from, d) => this.said.push(`${from}:${d}`));
  }
  get r(): any { return this.room; }
  begin(load = true, round = 0): void {
    if (this.room.host) this.s.all = this.room.seats.map((s) => ({ id: s.id, x: 0 }));
    this.match = new Match<State, number>(this.room, {
      read: () => this.go,
      step: (i) => { this.s.t++; this.s.chance = (this.s.chance * 48271) % 2147483647; for (const p of this.s.all) p.x += i[p.id] ?? 0; },
      save: () => this.s,
      told: (e) => this.told.push(e),
      glide: ['x'],
      own: { of: (s, me) => s.all.find((p) => p.id === me), move: (p, i, s) => { if (s.t >= 0) p.x += i; } },
      ...(load ? { load: (s: State | null) => { this.loads++; if (s) this.s = s; } } : {}),
    }, round);
  }
  step(): void { if (!this.asleep) { this.match?.step(); this.match?.state(); } }
  /** The page is gone and says nothing: its lines close. */
  crash(): void { this.gate.dead = true; const r = this.r; r.line?.close(); r.over = true; clearInterval(r.timer); this.match = null; for (const l of r.links.values()) l.peer.pc.close(); }
  /** As a phone that shows something else: nothing runs, and what comes in waits. */
  freeze(): void {
    this.asleep = true;
    clearInterval(this.r.timer);
    for (const l of this.r.links.values()) { const { heard, lost } = l.peer; l.peer.heard = (...a: unknown[]) => this.held.push(() => heard(...a)); l.peer.lost = () => this.held.push(lost); this.held.push(() => { l.peer.heard = heard; l.peer.lost = lost; }); }
  }
  thaw(): void {
    this.asleep = false;
    this.r.timer = setInterval(() => this.r.tick(), 1000);
    this.step();
    for (const f of this.held.splice(0)) f();
  }
}
/** From now on nothing gets from one to the other, and neither is told. */
export function part(a: Device, b: Device): void {
  for (const [x, y] of [[a, b], [b, a]]) { const l = x.r.links.get(y.room.me); if (l) { l.peer.heard = () => {}; l.peer.send = () => {}; } const dial = x.r.dial.bind(x.r); x.r.dial = (id: number, n: number) => { const l = dial(id, n); if (id === y.room.me) l.peer.offer = l.peer.take = async () => {}; return l; }; }
}
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(ok: () => boolean, ms: number): Promise<number> { const at = performance.now(); while (!ok()) { if (performance.now() - at > ms) return -1; await wait(20); } return Math.round(performance.now() - at); }
/** The way of one device to the meeting service. */
export interface Gate { device: Device | null; off: boolean; dead: boolean; lost: (() => void)[] }
function gated(real: Meet): Meet & { gate: Gate } {
  const gate: Gate = { device: null, off: false, dead: false, lost: [] };
  const through = (f: () => void) => { if (gate.off || gate.dead) return; if (gate.device?.asleep) gate.device.held.push(f); else f(); };
  const check = () => { if (gate.off || gate.dead) throw new LanError('offline'); };
  return {
    gate,
    async open(on, ...rest) { check(); const l = await real.open({ heard: (f, d) => through(() => on.heard(f, d)), lost: (moved) => through(() => on.lost(moved)) }, ...rest); gate.lost.push(() => { l.close(); on.lost(); }); return { ...l, tell: (to, d) => through(() => l.tell(to, d)) }; },
    async join(code, on) { check(); const l = await real.join(code, { heard: (d) => through(() => on.heard(d)), lost: on.lost }); return { ...l, tell: (d) => through(() => l.tell(d)) }; },
  };
}
/** A device without a network: nothing goes in or out, and nobody is told, not even the service, until it is back. */
export function offline(d: Device): void { d.gate.off = true; for (const l of d.r.links.values()) { l.peer.heard = () => {}; l.peer.send = () => {}; } }
export function online(d: Device): void { d.gate.off = false; if (d.r.line) for (const f of d.gate.lost.splice(0)) f(); }
let count = 0;
export const meeting = (handover = true, back?: number) => { const real = meetTabs(`test-${count++}`); return { game: 'test', version: 1, seats: 6, handover, back, get meet() { return gated(real); } }; };
export const everybody: Device[] = [];
export const add = (r: Room): Device => { const d = new Device(r); everybody.push(d); return d; };
export async function group(n: number, { handover = true, begin = true, load = true, back = undefined as number | undefined } = {}): Promise<Device[]> {
  const about = meeting(handover, back), all = [add(await Room.open({ ...about }))];
  // A busy Chrome sometimes cannot even begin to connect.
  const join = async (tries = 3): Promise<Room> => { try { return await Room.join(all[0].room.code, { ...about }); } catch (e) { if (!tries || (e as Error).name !== 'OperationError') throw e; await wait(300); return join(tries - 1); } };
  while (all.length < n) all.push(add(await join()));
  if (handover && (await until(() => all.every((d) => [...d.r.links.values()].filter((l) => l.open).length === n - 1), 15000)) < 0) throw new Error('not all are connected: ' + all.map((d) => d.room.me + '>' + [...d.r.links.values()].map((l: any) => l.id + (l.open ? '' : '?' + l.peer.pc.connectionState + '/' + l.peer.pc.signalingState + '/' + l.peer.pc.iceGatheringState)).join(',')).join(' '));
  if (begin) { for (const d of all) d.begin(load); await wait(700); }
  return all;
}
setInterval(() => { for (const d of everybody) d.step(); }, 1000 / 60);
Object.assign(window, { lab: { tabs: meetTabs('pages'), Room, group, part, offline, online, wait, until, meeting, add } });
