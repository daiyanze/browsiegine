// Rooms that others see without a code: what is said between devices when much of it gets lost, what the list makes of it, a
// room on a server, and real rooms in Chrome whose host locks, leaves and is followed by another one.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { aroundCast, LONGEST, Nearby } from '../src/lan/index.ts';
import { Beacon, ServerRoom } from '../src/lan/serve.ts';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 5000) => { for (const end = performance.now() + ms; performance.now() < end; await wait(10)) if (fn()) return true; return !!fn(); };

/** A network. `lose` says which texts get lost, and a device in `off` is out of it. Everybody hears itself as well. */
function network(lose = () => false) {
  const ears = new Set(), net = { log: [], off: new Set(), get listening() { return ears.size; }, say: (text) => { for (const e of [...ears]) e.fn(text); } };
  net.cast = (name) => ({
    send(text) { net.log.push([name, text]); if (net.off.has(name) || lose(name, text)) return; for (const e of [...ears]) setTimeout(() => { if (ears.has(e) && !net.off.has(e.name)) e.fn(text); }, 1); },
    on(fn) { const e = { name, fn }; ears.add(e); return () => ears.delete(e); },
  });
  net.around = (name) => aroundCast(net.cast(name));
  return net;
}
/** A room as a `Beacon` needs it. */
function made(more = {}) {
  let ear = null;
  const room = { id: 'room1', code: 'ABCD', host: true, lead: 0, locked: false, closed: false, seats: [{ id: 0, name: 'Ann' }], sign: { game: 'g', version: 2, most: 3, term: 0, door: true }, answer: (part, by) => { if (part === 'near') ear = by; }, ...more };
  return Object.assign(room, { be(to) { Object.assign(room, to); ear?.heard(0, null); }, end() { room.closed = true; ear?.over(); } });
}
const about = { game: 'g', version: 2 };
const brief = (n) => n.rooms.map((r) => `${r.code} ${r.name} ${r.people}/${r.seats} ${r.no}`.trim()).join(', ');

async function ways() {
  const net = network(), a = net.around('a'), b = net.around('b'), saw = [], own = [];
  await wait(50);
  check('nobody listens and nothing is said before it is needed', !net.listening && !net.log.length);
  a.show('one');
  const stop = b.look((from, text) => saw.push(text)), mine = a.look((_, t) => own.push(t));
  check('who looks sees what is already there, soon', await until(() => saw.length, 500) && saw[0] === 'one', saw.join());
  a.show('two'); await wait(700);
  check('a change is told once, though it is said three times', saw.join() === 'one,two' && net.log.filter(([, t]) => t.endsWith('is two')).length >= 3, saw.join());
  check('the own one is left out', !own.length, own.join());
  const late = []; const end = b.look((_, t) => late.push(t));
  check('one who looks later as well gets what is there at once', late.join() === 'two');
  end();
  for (const t of ['', 'x', 'syndroo1', 'syndroo1 zz', 'syndroo1 zz is ', 'syndroo1 ZZ is x', 'syndroo2 zz is x', 'syndroo1 zz off', `syndroo1 zz is ${'x'.repeat(2000)}`, null, 7]) net.say(t);
  check('rubbish is not told', saw.length === 2, JSON.stringify(saw));
  for (let i = 0; i < 300; i++) net.say(`syndroo1 f${i} is x`);
  check('nobody can fill the memory', saw.length < 205, String(saw.length));
  saw.length = 0; stop();
  const again = b.look((_, t) => saw.push(t));
  check('one who looks anew asks again', await until(() => saw.includes('two'), 1500)); saw.length = 0;
  a.show(null);
  check('taken down it is gone at once', await until(() => saw.length, 300) && saw[0] === null);
  mine(); again(); await wait(600);
  const said = net.log.length; await wait(2500);
  check('then it is quiet again', !net.listening && net.log.length === said);
}

async function losses() {
  // Two of three get lost, always the same ones so that it comes out the same each time.
  let n = 0;
  const net = network(() => n++ % 3 !== 2), a = net.around('a'), b = net.around('b'), saw = [];
  a.show('here');
  const stop = b.look((_, t) => saw.push(t));
  check('it gets there though most gets lost', await until(() => saw.length, 5000), saw.join());
  await wait(10000);
  check('and it does not come and go', saw.join() === 'here', JSON.stringify(saw));
  net.off.add('a');
  const at = performance.now(), gone = await until(() => saw.at(-1) === null, 12000), took = performance.now() - at;
  check('who is cut off is gone after a while', gone && took > 5000 && took < 11500, took.toFixed());
  net.off.delete('a');
  check('and there again', await until(() => saw.at(-1) === 'here', 9000));
  stop(); a.show(null); await wait(600);
}

async function lists() {
  const net = network(), list = new Nearby(net.around('me'), about), changes = [];
  list.on('change', (rooms) => changes.push(rooms.length));
  const room = made(), beacon = new Beacon(room, net.around('a'), { data: { map: 'moon' } });
  await until(() => list.rooms.length);
  check('a room is in the list', brief(list) === 'ABCD Ann 1/3' && list.rooms[0].id === 'room1' && list.rooms[0].data.map === 'moon', JSON.stringify(list.rooms));
  room.be({ seats: [0, 1, 2].map((id) => ({ id, name: `P${id}` })) });
  check('full', await until(() => brief(list) === 'ABCD P0 3/3 full'), brief(list));
  room.be({ seats: room.seats.slice(0, 2), locked: true });
  check('begun', await until(() => brief(list) === 'ABCD P0 2/3 closed'), brief(list));
  room.be({ locked: false, code: 'WXYZ' });
  check('open again, with another code', await until(() => brief(list) === 'WXYZ P0 2/3'), brief(list));
  beacon.name = '  The   den '; beacon.data = { map: 'sea' };
  check('a name of its own and other data', await until(() => brief(list) === 'WXYZ The den 2/3' && list.rooms[0].data.map === 'sea'), brief(list));
  const before = changes.length;
  room.be({}); await wait(100);
  check('no change, no word', changes.length === before);

  // Another device becomes the host, and the old one has not noticed yet.
  const two = made({ id: 'room2', code: 'TWOO', seats: [{ id: 0, name: 'Two' }] }), second = new Beacon(two, net.around('b'));
  await until(() => list.rooms.length === 2);
  const heir = made({ host: false, lead: 0, code: 'HEIR', seats: [{ id: 1, name: 'Bo' }] }), third = new Beacon(heir, net.around('c'));
  await wait(50);
  check('only the host shows the room', list.rooms.length === 2, brief(list));
  heir.be({ host: true, lead: 1, sign: { ...heir.sign, term: 1 } });
  check('the new host counts, in the same place', await until(() => list.rooms[0].code === 'HEIR') && list.rooms.length === 2, brief(list));
  beacon.data = { map: 'late' }; await wait(50);
  check('whatever the old one still says', list.rooms[0].code === 'HEIR', brief(list));
  room.be({ host: false });
  await wait(50);
  check('and when it is silent', list.rooms[0].code === 'HEIR' && list.rooms.length === 2, brief(list));
  heir.end(); await until(() => list.rooms.length === 1);
  check('a room that is over is gone', brief(list) === 'TWOO Two 1/3' && third.closed, brief(list));
  room.be({ host: true });
  check('one that comes back gets its old place', await until(() => list.rooms.length === 2) && list.rooms[0].id === 'room1', brief(list));
  two.be({ sign: { ...two.sign, door: false } });
  check('without a door it is not to be seen', await until(() => list.rooms.length === 1));
  two.be({ sign: { ...two.sign, door: true } }); await until(() => list.rooms.length === 2);
  second.hidden = true;
  check('hidden for a while', await until(() => list.rooms.length === 1) && !second.closed);
  second.hidden = false; await until(() => list.rooms.length === 2);
  check('and back in its place', list.rooms[1].id === 'room2' && !list.rooms[1].playing && !list.rooms[1].served);
  two.be({ round: 0 });
  check('one may come in though a match is on', await until(() => list.rooms[1]?.playing) && list.rooms[1].no === '');
  two.be({ round: null }); await until(() => !list.rooms[1]?.playing);
  second.close();
  check('a room can hide', await until(() => list.rooms.length === 1) && second.closed);
  let much = 0;
  for (const fn of [() => { beacon.data = 'é'.repeat(260); }, () => new Beacon(made(), net.around('x'), { data: 'x'.repeat(600) })]) try { fn(); } catch { much++; }
  check('too much is said at once', much === 2 && beacon.data.map === 'late');
  const old = new Beacon(made({ id: 'room3', code: 'OLDD', sign: { ...room.sign, version: 1 } }), net.around('d')), other = new Beacon(made({ id: 'room4', sign: { ...room.sign, game: 'h' } }), net.around('e'));
  check('another version is in it, another game is not', await until(() => list.rooms.length === 2) && list.rooms[1].no === 'version', brief(list));
  old.close(); other.close(); await until(() => list.rooms.length === 1);

  const good = { g: 'g', v: 2, i: 'r9', t: 0, c: 'GOOD', n: 'x', p: 1, m: 2 };
  for (const [i, c] of [null, 7, [], {}, { ...good, c: '' }, { ...good, c: '<b>' }, { ...good, p: -1 }, { ...good, m: 1.5 }, { ...good, t: null }, { ...good, i: '' }, { ...good, i: {} }, { ...good, v: {} }].entries()) net.say(`syndroo1 bad${i} is ${JSON.stringify(c)}`);
  net.say('syndroo1 bad99 is {');
  await wait(20);
  check('rubbish is no room', list.rooms.length === 1, brief(list));
  net.say(`syndroo1 good is ${JSON.stringify({ ...good, i: '__proto__', n: ` ${'long \n'.repeat(20)}` })}`);
  check('a name is short and on one line', list.rooms.at(-1).name.length <= 16 && !/\n/.test(list.rooms.at(-1).name), JSON.stringify(list.rooms));
  const longest = made({ id: 'x'.repeat(12), code: 'ABCDEFGH', seats: [] });
  let text = ''; new Beacon(longest, { show: (t) => { text = t; }, look: () => () => {} }, { name: '"'.repeat(8) + '😀'.repeat(8), data: 'x'.repeat(498) });
  check('the largest notice fits', new TextEncoder().encode(text).length <= LONGEST - 200, String(text.length));
  list.close(); beacon.close();
  check('closed it is empty', !list.rooms.length);
}

/** An `Around` of a system that shows each change under another name, the new one first, and that says what is wrong. */
async function systems() {
  let see = null, say = null; const rows = [];
  const around = { show() {}, look(fn, state) { see = fn; say = state; return () => {}; } };
  const room = made(), beacon = new Beacon(room, { show: (t) => rows.push(t), look: () => () => {} }, { data: 1 }), list = new Nearby(around, about);
  let told = 0; list.on('change', () => told++);
  beacon.data = 2; beacon.data = 3;
  see('n1', rows[0]); see('n2', rows[1]);
  check('under a new name it is the same room', list.rooms.length === 1 && list.rooms[0].data === 2, JSON.stringify(list.rooms));
  see('n1', rows[0]);
  check('the old one said again does not count', list.rooms[0].data === 2);
  see('n1', null);
  check('nor does it take the room along', list.rooms.length === 1 && told === 2, String(told));
  see('n3', rows[2]); see('n2', null);
  check('and once more', list.rooms.length === 1 && list.rooms[0].data === 3);
  const late = new Nearby({ show() {}, look(fn) { fn('n3', rows[2]); fn('n2', rows[1]); return () => {}; } }, about);
  check('whoever finds both takes the later one, in any order', late.rooms.length === 1 && late.rooms[0].data === 3);
  told = 0; say('blocked'); say('blocked');
  check('the list says why it sees nothing', list.no === 'blocked' && told === 1);
  say(''); check('and that it works again', list.no === '' && told === 2);
  const began = list.searching; say('blocked'); const blind = list.searching; say(''); told = 0;
  check('it says for how long an empty list means nothing', began && !blind && list.searching && await until(() => told === 1, 4000) && !list.searching);
  list.close(); say('offline'); check('closed it says nothing', told === 1 && !list.searching);

  let state = null; const cast = aroundCast({ send() {}, on(fn, s) { state = s; return () => {}; } }), one = new Nearby(cast, about);
  state('offline'); const two = new Nearby(cast, about);
  check('a way that only sends can say so too, also to who comes later', one.no === 'offline' && two.no === 'offline');
  state(''); check('and both hear that it is over', !one.no && !two.no);
  one.close(); two.close();
  beacon.close();
}

async function server() {
  const net = network(), room = new ServerRoom({ ...about, seats: 2, code: 'SERV' }), list = new Nearby(net.around('me'), about), beacon = new Beacon(room, net.around('s'), { name: 'Living room' });
  check('a server shows its room', await until(() => brief(list) === 'SERV Living room 0/2'), brief(list));
  const join = (name) => { const end = room.enter({ send() {}, close() {} }); end.heard({ ...about, line: 1 }); end.heard({ n: { k: 'hello', name } }); return end; };
  const first = join('Ann'); join('Bo');
  check('who comes in is counted', await until(() => brief(list) === 'SERV Living room 2/2 full'), brief(list));
  first.lost(); await until(() => list.rooms[0]?.people === 1);
  const match = room.play({ step() {}, save: () => 1, late: true }, { round: 1 });
  check('a server is said to be one, and that it plays', await until(() => list.rooms[0]?.playing) && list.rooms[0].served && list.rooms[0].no === '', JSON.stringify(list.rooms));
  match.end(); check('the match is over', await until(() => list.rooms[0]?.playing === false));
  await room.lock(); check('locked', await until(() => list.rooms[0]?.no === 'closed'));
  await room.lock(false); room.code = 'NEWC'; check('a new code', await until(() => brief(list) === 'NEWC Living room 1/2'), brief(list));
  room.close(); check('closed it is gone', await until(() => !list.rooms.length) && beacon.closed);
  list.close();
}

async function real() {
  const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');
  const js = (await build({ stdin: { contents: "export * from './src/lan/index.ts';", resolveDir: '.' }, bundle: true, format: 'iife', globalName: 'lan', write: false })).outputFiles[0].text;
  const web = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><script>${js.replaceAll('</script', '<\\/script')}</script>`); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(), context = await browser.newContext(), wrong = [];
  const open = async () => { const p = await context.newPage(); p.on('pageerror', (e) => wrong.push(String(e))); await p.goto(`http://127.0.0.1:${web.address().port}`); return p; };
  try {
    const host = await open(), rest = await open();
    await host.evaluate(async () => {
      const room = (window.room = await lan.Room.open({ game: 'g', version: 2, seats: 3, name: 'Ann', handover: true, meet: lan.meetTabs() }));
      window.beacon = new lan.Beacon(room, lan.aroundTabs());
    });
    const got = await rest.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 10000) => { for (const end = performance.now() + ms; performance.now() < end; await wait(10)) if (fn()) return true; return false; };
      const list = (window.list = new lan.Nearby(lan.aroundTabs(), { game: 'g', version: 2 })), got = {};
      got['another page sees the room'] = await until(() => list.rooms[0]?.name === 'Ann');
      const about = (name) => ({ game: 'g', version: 2, seats: 3, name, handover: true, meet: lan.meetTabs() });
      window.rooms = [];
      for (const name of ['Bo', 'Cleo']) { const room = await lan.Room.join(list.rooms[0].code, about(name)); rooms.push(room); new lan.Beacon(room, lan.aroundTabs()); }
      got['and comes in with what it says'] = await until(() => list.rooms[0].no === 'full' && list.rooms[0].people === 3);
      got['the room is the same for those who are in it'] = rooms.every((r) => r.id === list.rooms[0].id);
      window.was = list.rooms[0].id;
      return got;
    });
    for (const [name, ok] of Object.entries(got)) check(name, ok);
    const list = (fn) => rest.waitForFunction(fn, null, { timeout: 10000 }).then(() => true, () => false);
    await host.evaluate(() => room.lock());
    check('locked it has begun', await list(() => list.rooms[0]?.no === 'closed'));
    await host.evaluate(() => room.lock(false));
    check('and may be entered again', await list(() => list.rooms[0]?.no === 'full'));
    // The page goes away, which is how most people leave.
    await host.close();
    check('the host closes the page and another one shows the room', await list(() => list.rooms.length === 1 && list.rooms[0].name === 'Bo' && list.rooms[0].people === 2 && list.rooms[0].id === was && rooms[0].host), await rest.evaluate(() => JSON.stringify(list.rooms)));
    check('with a code that is right', await rest.evaluate(async () => { const r = await lan.Room.join(list.rooms[0].code, { game: 'g', version: 2, seats: 3, handover: true, meet: lan.meetTabs() }); const ok = r.id === was; r.leave(); return ok; }));
    await rest.evaluate(() => { for (const r of rooms) r.leave(); });
    check('when all have left it is gone', await list(() => !list.rooms.length));

    // With `back`, a page that is closed does not say that the room is over.
    const keeps = await open();
    await keeps.evaluate(async () => { window.room = await lan.Room.open({ game: 'g', version: 2, name: 'Dan', handover: true, back: 60, meet: lan.meetTabs() }); new lan.Beacon(room, lan.aroundTabs()); });
    await list(() => list.rooms[0]?.name === 'Dan');
    await keeps.evaluate(() => room.lock());
    check('locked with a kept seat', await list(() => list.rooms[0]?.no === 'closed'));
    await keeps.close();
    check('a page that is gone shows nothing, also with `back`', await rest.waitForFunction(() => !list.rooms.length, null, { timeout: 3000 }).then(() => true, () => false));
  } catch (e) { check('it goes through', false, String(e)); }
  check('no errors', !wrong.length, wrong.join(' | '));
  await browser.close();
  web.close();
}

await Promise.all([ways(), losses(), lists(), systems(), server(), real()]);
process.exit(failures ? 1 : 0);
