// Several devices in one page, as in handover-page.ts, each with its mods, and a game that runs in frames.
import { Match, Room } from '../src/lan';
import { FrameRoom, ModFrame, ModKind, SharedMods, type SharedModsOptions, enter, group as parts, modFile, num, shareRoom, sharedRoom } from '../src/mods';
import { add, type Device, group, meeting, offline, online, until, wait } from './handover-page';

export const KIND = new ModKind({ call: 'Run', api: 2, parts: { speed: num(1, 50), map: parts({}, { size: num(1, 9) }), list: parts({}, { n: num(0, 9) }) } });
export const mod = (id: string, speed = 5, more: object = {}) => modFile(`${id}.json`, JSON.stringify({ api: 2, id, version: '1.0.0', name: { en: `The ${id}`, zh: id }, speed, ...more }));
type Mods = SharedMods<typeof KIND>;

interface Given { together: boolean }
interface State { t: number; all: { id: number; x: number }[] }
/** The game in the frame: a mod says how fast everybody goes. */
async function play(): Promise<void> {
  const door = enter<Given>()!, speed = door.load(KIND)[0]?.speed ?? 1, room = await sharedRoom(door);
  let go = 1, s: State = { t: 0, all: room.seats.map((p) => ({ id: p.id, x: 0 })) }, asked = 0;
  const heard: string[] = [];
  for (const k of ['seats', 'host', 'link', 'ended'] as const) room.on(k, (x?: unknown) => heard.push(`${k}${x ?? ''}`));
  const match = new Match<State, { x: number; at: number }>(room, {
    read: () => ({ x: go, at: 0 }),
    step: (i) => { s.t++; for (const p of s.all) p.x += (i[p.id]?.x ?? 0) * speed; },
    save: () => s, load: (was) => { if (was) s = was; }, glide: ['x'],
    told: (e) => door.say({ told: e }),
  }, 4);
  door.onTell = (m: any) => {
    if (m.go !== undefined) go = m.go;
    if (m.tell) match.tell(m.tell);
    if (m.cheat) for (const note of [{ k: 'bye' }, { k: 'say', from: 1, d: 'x' }, { k: 'lead', t: 99, id: room.me }, { k: 'call', d: 1 }]) for (const p of room.seats) room.send(p.id, note);
    // How long the way through the page takes: the word to this frame and back.
    if (m.ping) { asked = performance.now(); parent.postMessage({ syndroo: 'say', said: { ping: asked } }, '*'); }
    if (m.pong) door.say({ took: performance.now() - asked });
    if (m.look) door.say({ look: { host: room.host, lead: room.lead, seats: room.seats.length, closed: room.closed, is: room instanceof FrameRoom, heard, s: match.state() } });
  };
  setInterval(() => match.step(), 1000 / 60);
  door.say('up');
}

/** A device with its mods, as soon as it has a room. */
const withMods = (d: Device, o: Partial<SharedModsOptions<typeof KIND>> = {}): Device & { m: Mods; seen: number } => {
  const x = Object.assign(d, { m: new SharedMods(d.room, { kind: KIND, ...o }), seen: 0 });
  x.m.on('change', () => { x.seen++; });
  return x;
};
async function crew(n: number, o: Partial<SharedModsOptions<typeof KIND>> = {}, how: object = {}) {
  const all = (await group(n, { begin: false, ...how })).map((d) => withMods(d, o));
  await wait(100);
  return all;
}
const why = (f: () => void) => { try { f(); return ''; } catch (e) { return (e as Error).message; } };

if (enter()) void play();
else Object.assign(window, { t: { KIND, Match, ModFrame, Room, SharedMods, add, crew, group, meeting, mod, modFile, offline, online, shareRoom, until, wait, why, withMods, script: document.querySelector('script')!.textContent } });
