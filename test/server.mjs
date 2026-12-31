// A room on a server: no page around it, real WebSockets to it, and players with the same `Room` as ever. The page of the
// players is made up. `test/lan.mjs server` plays the example in real browsers.
import { ServerRoom, steady } from '../src/lan/server.ts';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
check('the server needs no page', typeof document === 'undefined' && typeof ServerRoom === 'function');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 5000) => { for (const end = performance.now() + ms; performance.now() < end; await wait(10)) if (fn()) return true; return !!fn(); };
const kept = new Map();
globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
globalThis.sessionStorage = globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
globalThis.addEventListener ??= () => {}; globalThis.removeEventListener ??= () => {};
const { Chat, Match, meetServer, Room } = await import('../src/lan/index.ts');

/** A server with one room, and what a test does to its lines: cut them, or let nothing out. */
function serve(about) {
  const room = new ServerRoom(about), lines = [];
  const web = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    fetch: (req, s) => (s.upgrade(req, { data: {} }) ? undefined : new Response('', { status: 404 })),
    websocket: {
      open(ws) { const l = { ws, stuck: false, sent: [] }; lines.push(l); ws.data.end = room.enter({ send: (d) => { l.sent.push(d); ws.send(JSON.stringify(d)); }, close: () => ws.close(), behind: () => l.stuck }); },
      message(ws, m) { let d = null; try { d = JSON.parse(m); } catch { /* It is nothing. */ } ws.data.end.heard(d); },
      close(ws) { ws.data.end.lost(); },
    },
  });
  const meet = meetServer(`http://127.0.0.1:${web.port}`);
  return { room, lines, web, meet, stop() { room.close(); web.stop(true); } };
}
const why = async (p) => { try { (await p).leave(); return 'in'; } catch (e) { return e.why ?? String(e); } };
const base = { game: 'g', version: 2 };

const cases = {
  async 'everybody has a seat but the server'() {
    const s = serve({ ...base, code: 'ABCD', seats: 2 }), a = await Room.join('ABCD', { ...base, meet: s.meet, name: 'Ann', handover: true }), b = await Room.join('ABCD', { ...base, meet: s.meet, name: 'Bo' });
    await until(() => a.seats.length === 2);
    check('the players have the seats, and none of them is the host', a.me === 0 && b.me === 1 && [a, b].every((r) => r.served && !r.host && r.lead === -1 && r.code === 'ABCD' && r.seats.map((x) => x.name).join() === 'Ann,Bo'), JSON.stringify(a.seats));
    const other = { ...base, meet: s.meet };
    const no = await Promise.all([Room.join('ABCD', other), Room.join('ABCD', { ...other, game: 'h' }), Room.join('ABCD', { ...other, version: 1 })].map(why));
    check('who is one too many or has another game stays out', no.join() === 'full,game,version', no.join());
    const said = []; let answer = null; s.room.enter({ send: (d) => { answer = d; }, close() {} }).heard({ sdp: { type: 'offer' }, ...base });
    check('one from before there were servers is told that it is too old', answer?.no === 'version');
    s.room.on('said', (from, d) => said.push(`s${from}:${d}`)); a.on('said', (from, d) => said.push(`a${from}:${d}`)); b.on('said', (from, d) => said.push(`b${from}:${d}`));
    a.say('all'); await wait(60); a.say('you', { to: 1 }); a.say('server', { to: -1 }); await wait(60); s.room.say('hi'); s.room.say('only', { to: 0 });
    await until(() => said.length >= 7);
    check('what is said gets to whom it is for', said.sort().join() === 'a-1:hi,a-1:only,b-1:hi,b0:all,b0:you,s0:all,s0:server', said.join());
    const [ca, cb] = [new Chat(a), new Chat(b)]; ca.say('hello');
    check('the chat works', await until(() => cb.lines[0]?.text === 'hello' && cb.lines[0].from === 0));
    s.room.code = 'WXYZ';
    check('a new code is told', await until(() => a.code === 'WXYZ' && b.code === 'WXYZ'));
    for (const d of [null, 7, 'x', {}, { n: 'x' }, { n: null }, { n: [] }, { n: { k: 7 } }, { n: { k: 'do' } }, { n: { k: 'mesh', to: 0 } }, { n: { k: 'say', from: 0, d: 'false' } }, { b: '???' }, { b: 'AAAA' }, { n: { k: 'say', d: 'x'.repeat(70000) } }]) s.lines[1].ws.data.end.heard(d);
    check('rubbish does no harm', s.room.seats.length === 2 && !said.some((s) => /xxx|0:false/.test(s)), said.join().slice(0, 200));
    b.leave();
    check('who leaves makes room', await until(() => a.seats.length === 1) && (await Room.join('WXYZ', other)).me === 1);
    let ended = ''; a.on('ended', (how) => { ended = how; });
    s.room.close();
    check('when the server is done, so is the room', await until(() => ended === 'left'), ended);
    s.stop();
  },
  async 'a match'() {
    const s = serve({ ...base, back: 20 }), about = { ...base, meet: s.meet, back: 20 }, rooms = [await Room.join('ROOM', about), await Room.join('ROOM', about)], ids = new Set(), told = [[], []], links = [];
    // As long as this it is packed.
    const long = Array.from({ length: 2000 }, (_, i) => (i * 7919) % 1000);
    const g = { t: 0, all: [{ id: 0, x: 0 }, { id: 1, x: 0 }], long };
    const match = s.room.play({ step: (by) => { g.t++; for (const k of Object.keys(by)) ids.add(k); for (const p of g.all) p.x += by[p.id] ?? 0; if (g.t === 60) match.tell('one second'); }, save: () => g, check: (i) => (i === 1 ? i : null) }, { round: 3 });
    const begin = performance.now();
    check('the door is closed and the round is known', await until(() => rooms.every((r) => r.round === 3 && r.locked)) && (await why(Room.join('ROOM', about))) === 'closed');
    const ms = rooms.map((r, i) => new Match(r, { read: () => 1, step() {}, save: () => null, told: (e) => told[i].push(e), glide: ['x'] }, 3)), stops = ms.map((m) => steady(60, () => m.step()));
    await until(() => ms.every((m) => (m.state()?.all[1].x ?? 0) > 60));
    const [x, y] = ms.map((m) => m.state());
    check('both see what the server says', !!x && !!y && Math.abs(x.t - y.t) < 6 && x.all[0].x > 40 && String(x.long) === String(long) && !ms.some((m) => m.waiting), JSON.stringify(x?.all));
    check('only players do something', [...ids].sort().join() === '0,1', [...ids].join());
    check('what happened is told once', await until(() => told.every((t) => t.join() === 'one second')), JSON.stringify(told));
    const rate = g.t / ((performance.now() - begin) / 1000);
    check('it runs at its speed by itself', rate > 55 && rate < 62, rate.toFixed(1));
    s.lines[0].stuck = true;
    const before = s.lines[0].sent.length; s.room.say('late'); await wait(300);
    const more = s.lines[0].sent.slice(before);
    check('a slow line gets only what must not get lost', more.some((m) => m.n?.d === 'late') && !more.some((m) => m.b), more.length);
    s.lines[0].stuck = false;
    rooms[1].on('link', (up) => links.push(up));
    s.lines[1].ws.close();
    check('the seat of one who drops out is kept', await until(() => s.room.seats[1]?.gone && links[0] === false));
    check('and the player comes back to it', await until(() => links[1] === true && !s.room.seats[1].gone, 8000) && rooms[1].me === 1 && rooms[1].round === 3, links.join());
    const x1 = g.all[1].x;
    check('the match goes on for both', await until(() => g.all[1].x > x1 + 20 && !ms[1].waiting && ms[1].state().all[1].x > x1));
    match.end(); const t = g.t; await wait(100);
    check('the end of the match stops the rules', g.t === t && await until(() => rooms[0].round === null));
    for (const f of stops) f();
    s.stop();
  },
  async 'one that says nothing'() {
    const s = serve(base), mute = [];
    const end = s.room.enter({ send: (d) => mute.push(d), close: () => mute.push('closed') });
    end.heard({ line: 1, ...base }); end.heard({ n: { k: 'hello', name: 'Mute' } });
    const quiet = []; s.room.enter({ send() {}, close: () => quiet.push(performance.now()) });
    const from = performance.now();
    check('a line without a word is closed', s.room.seats.length === 1 && await until(() => quiet.length, 7000));
    check('who is silent for long is out', await until(() => !s.room.seats.length, 19000) && performance.now() - from > 14000 && mute.at(-1) === 'closed');
    s.stop();
  },
  async 'nobody there'() {
    check('no server at the address', (await why(Room.join('ROOM', { ...base, meet: meetServer('http://127.0.0.1:9') }))) === 'offline');
    check('a page cannot open a room there', (await why(Room.open({ ...base, meet: meetServer('http://127.0.0.1:9') }))) === 'unsupported');
  },
};
await Promise.all(Object.values(cases).map((fn) => fn()));
console.log(failures ? `${failures} failed` : 'all good');
process.exit(failures ? 1 : 0);
