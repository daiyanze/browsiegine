// Who is in which team: places, who may do what, and that every device has the same, also on a server, with another host and
// after somebody was cut off. The rooms are made up here, all but the one on a server. `test/phone/page.ts` has real ones.
import { ServerRoom, Teams } from '../src/lan/serve.ts';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Some devices with a room each. What one says reaches the others a little later, and not at all while they are `cut`. */
function group(n) {
  const all = [], g = { all, lead: 0, seats: Array.from({ length: n }, (_, id) => ({ id })), cut: new Set() };
  g.add = (id) => {
    let ear = null; const fns = new Set();
    const room = { me: id, closed: false, get lead() { return g.lead; }, get host() { return g.lead === id; }, get seats() { return g.seats; },
      on: (_, fn) => { fns.add(fn); return () => fns.delete(fn); }, answer: (_, by) => { ear = by; },
      call(part, d, to) { if (part !== 'team') throw new Error(part); const text = JSON.stringify(d); if (!g.cut.has(id)) for (const o of all) if (o !== me && (to === undefined || to === o.id)) setTimeout(() => { if (!g.cut.has(o.id)) o.hear(id, JSON.parse(text)); }, 1); } };
    const me = { id, room, teams: null, seen: 0, hear: (from, d) => ear?.heard(from, d), told: () => { for (const fn of [...fns]) fn(); }, over: () => ear?.over(), begin(about) { me.teams = new Teams(room, about); me.teams.on('change', () => { me.seen++; }); return me.teams; } };
    all[id] = me;
    return me;
  };
  g.tell = () => { for (const o of all) if (o && g.seats.some((s) => s.id === o.id) && !g.cut.has(o.id)) o.told(); };
  for (let i = 0; i < n; i++) g.add(i);
  return g;
}
const text = (t) => JSON.stringify(t.all);
const same = (g) => new Set(g.all.filter((o) => g.seats.some((s) => s.id === o.id)).map((o) => text(o.teams))).size === 1;
async function begun(n, about) { const g = group(n), ts = g.all.map((o) => o.begin(about)); await wait(10); return { g, ts }; }

{
  const { g, ts: [a, b, c] } = await begun(8, { size: 4 });
  check('eight people make two teams of four', text(a) === '[[0,2,4,6],[1,3,5,7]]' && same(g), text(a));
  check('every device knows its own', g.all.every((o) => o.teams.mine === o.id % 2 && o.teams.of(3) === 1));
  check('nobody gets into a full one', a.full(0) && !b.join(0) && !a.join(1) && !b.join(7) && !b.join(NaN) && !b.join(-1));
  g.seats = g.seats.filter((s) => s.id !== 0 && s.id !== 2); g.lead = 1; g.tell(); await wait(10);
  check('who leaves makes room, and another one leads', text(b) === '[[4,6],[1,3,5,7]]' && same(g) && b.boss === 1, text(b));
  const [three, five, seven] = [3, 5, 7].map((i) => g.all[i].teams), was = g.all[4].seen;
  check('a guest asks', three.join(0) && three.mine === 1);
  await wait(10);
  check('and goes over', text(b) === '[[3,4,6],[1,5,7]]' && same(g) && g.all[4].seen === was + 1, text(b));
  check('two want the last place', five.join(0) && seven.join(0));
  await wait(10);
  check('and one gets it', b.all[0].length === 4 && b.all[1].length === 2 && same(g) && five.mine + seven.mine === 1, text(b));
  check('only the one who leads may do more', ![five.even(), five.shuffle(), five.move(1, 0), five.set({ size: 1 }), five.lock()].some(Boolean));
  for (const d of [null, 7, {}, { t: 'now', sizes: [9], at: [] }, { t: 'even' }, { t: 'shuffle' }, { t: 'lock', on: true }, { t: 'set', to: { teams: 3 } }, { t: 'move', id: 1, team: 0 }, { t: 'join' }, { t: 'want' }, { t: 'swap', id: 1, by: 4 }, { t: 'now', wants: 3, sizes: [1], at: [] }, { t: 'join', team: '__proto__' }]) { g.all[1].hear(5, d); g.all[4].hear(5, d); }
  await wait(10);
  check('not even with a changed game', b.size.join() === '4,4' && !b.locked && b.of(1) === 1 && same(g), text(b));
  check('it makes them even', b.even() && b.all.every((t) => t.length === 3) && !!b.move(b.all[0][0], 1) && b.all[1].length === 4);
  const mixes = new Set();
  let fair = true;
  for (let i = 0; i < 30; i++) { b.shuffle(); mixes.add(text(b)); fair &&= b.all.every((t) => t.length === 3); }
  await wait(10);
  check('and shuffles them', mixes.size > 5 && fair && same(g), mixes.size);
  b.lock(); await wait(10);
  check('in a round nobody goes over', !five.join(1 - five.mine) && !b.shuffle() && five.locked);
  g.seats = [...g.seats, { id: 0 }]; g.add(0).begin({ size: 99 }); g.tell(); await wait(10);
  check('who comes in then still gets a place, and hears how things are', g.all[0].teams.mine >= 0 && g.all[0].teams.locked && same(g), text(g.all[0].teams));
  g.all[4].over();
  check('without a room nothing is asked', !g.all[4].teams.join(0) && c !== undefined);
}
{
  const { g, ts: [a, b, c, d] } = await begun(5, { size: 2, together: true });
  check('all on one side, and who has no place goes to the next', text(a) === '[[0,1],[2,3]]' && a.of(4) === -1 && same(g) && !b.join(1), text(a));
  a.set({ size: 3 }); await wait(10);
  check('with more room they stay together', text(d) === '[[0,1,2],[3,4]]' && same(g), text(d));
  a.set({ together: false }); await wait(10);
  const split = text(c);
  check('then in teams', split === '[[0,2,4],[1,3]]' && same(g), split);
  a.set({ teams: 3 }); check('three teams', a.size.join() === '3,3,3' && a.move(4, 2) && text(a) === '[[0,2],[1,3],[4]]', text(a));
  a.set({ teams: 2, size: [1, 4] }); await wait(10);
  check('who does not fit any more moves on', text(b) === '[[0],[1,2,3,4]]' && same(g), text(b));
}
{
  const { g, ts } = await begun(8, { size: 4 }), [a, b, c, d] = ts, now = async (want) => { await wait(10); return text(a) === want && same(g) && ts.every((t) => g.seats.every((s) => t.waits(s.id) === a.waits(s.id))); };
  check('one may wait for a full team', d.want(0) && !d.want(2) && !d.want(-1) && !d.want(NaN) && await now('[[0,2,4,6],[1,3,5,7]]') && c.waits(3) === 0 && c.waits(1) === -1, text(a));
  check('and changes places with who wants to come over', c.want(1) && await now('[[0,3,4,6],[1,2,5,7]]') && a.waits(3) === -1 && a.waits(2) === -1, text(a));
  check('one may stop waiting', c.want(0) && await now('[[0,3,4,6],[1,2,5,7]]') && a.waits(2) === 0 && c.want(1) && await now('[[0,3,4,6],[1,2,5,7]]') && a.waits(2) === -1);
  check('whoever leads lets two change places', a.swap(0, 7) && await now('[[3,4,6,7],[0,1,2,5]]') && !a.swap(0, 1) && !a.swap(0, 99) && !b.swap(0, 3), text(a));
  b.want(0); await wait(10); c.want(0); await wait(10);
  g.seats = g.seats.filter((s) => s.id !== 4); g.all[4].teams.close(); ts.splice(4, 1); g.tell();
  check('the first who waits gets the place that is free', await now('[[1,3,6,7],[0,2,5]]') && a.waits(2) === 0, text(a));
  g.cut.add(1); b.want(1); await wait(10); g.cut.delete(1); g.tell();
  check('who was cut off still gets over', await now('[[2,3,6,7],[0,1,5]]'), text(a));
  a.want(0); const stood = text(a); a.lock();
  check('nobody waits while it is locked', await now(stood) && g.seats.every((s) => b.waits(s.id) === -1) && !c.want(1) && !a.swap(0, 3));
}
{
  const { g, ts: [a, b, c] } = await begun(3, { size: 3 });
  g.cut.add(2); c.join(1); a.move(1, 0); await wait(10);
  g.cut.delete(2); g.tell(); await wait(10);
  check('one who was cut off hears what it missed, and is heard', b.mine === 0 && c.mine === 1 && same(g), text(c));
  g.cut.add(0); c.join(0); await wait(10);
  g.seats = g.seats.filter((s) => s.id !== 0); g.lead = 1; g.tell(); await wait(10);
  check('what the old host did not hear the new one does', c.mine === 0 && b.of(2) === 0, text(b));
}
{
  const kept = new Map(), room = new ServerRoom({ game: 'g', version: 1, code: 'HERE' }), rooms = [];
  Object.assign(globalThis, { document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }, sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) } });
  globalThis.localStorage ??= globalThis.sessionStorage; globalThis.addEventListener ??= () => {}; globalThis.removeEventListener ??= () => {};
  const { Room } = await import('../src/lan/index.ts'), later = (fn) => queueMicrotask(fn);
  const meet = { open: async () => { throw new Error('nobody opens'); }, join: async (_, side) => { const l = room.enter({ send: (d) => { const s = JSON.stringify(d); later(() => side.heard(JSON.parse(s))); }, close: () => later(() => side.lost()) }); return { server: true, tell: (d) => { const s = JSON.stringify(d); later(() => l.heard(JSON.parse(s))); }, close: () => later(() => l.lost()) }; } };
  const own = new Teams(room, { size: 2 });
  for (let i = 0; i < 3; i++) rooms.push(await Room.join('HERE', { game: 'g', version: 1, meet }));
  const [a, b, c] = rooms.map((r) => new Teams(r, { size: 9 }));
  await wait(20);
  check('on a server all have the same', [own, a, b, c].every((t) => text(t) === '[[0,2],[1]]') && c.mine === 0, text(c));
  check('the first player may do more there, others not', a.boss === 0 && !b.even() && b.boss === 0 && a.move(2, 1));
  await wait(20);
  check('and is heard', [own, a, b, c].every((t) => text(t) === '[[0],[1,2]]'), text(b));
  check('the last place is gone', !a.join(1) && c.join(0));
  await wait(20);
  check('a player goes over', [own, a, b, c].every((t) => text(t) === '[[0,2],[1]]'), text(b));
  own.lock(); await wait(20);
  check('the server may do all of it', c.locked && !b.join(1) && !a.shuffle());
  rooms[0].leave(); await wait(20);
  check('then the next one is first', b.boss === 1 && text(b) === '[[2],[1]]', text(b));
  room.close(); await wait(20);
  check('it is over with the room', !b.join(0) && !own.lock(false));
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
