// What happens when the host is gone: who follows, that the round goes on, and that there are never two.
import { build } from 'esbuild';
import { createServer } from 'node:http';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const js = (await build({ entryPoints: ['test/handover-page.ts'], bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><script>${js.replaceAll('</script', '<\\/script')}</script>`); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

/** Each runs in the page and returns what has to be true. They wait a lot, so they run side by side. */
const cases = {
  'the host leaves': async () => {
    const { group, wait, until } = lab;
    const [a, b, c] = await group(3);
    b.go = 1; c.go = 2;
    await wait(500);
    const was = structuredClone(c.match.state()), x = (d, id) => d.match.state().all.find((p) => p.id === id).x;
    a.room.leave();
    const took = await until(() => b.room.host && c.room.lead === 1, 3000);
    await wait(500);
    const now = c.match.state();
    const first = { 'at once': took >= 0 && took < 1000, 'the state goes on': now.t > was.t && now.t < was.t + 90 && x(c, 1) > was.all[1].x && x(c, 2) > was.all[2].x, 'chance too': b.s.chance !== 1 && b.loads === 1, 'both see the same': Math.abs(x(b, 2) - x(c, 2)) < 12, 'seats stay': c.room.me === 2 && c.room.seats.map((s) => s.id).join() === '1,2', 'one event': c.hosts.join() === '1' && b.hosts.join() === '1' };
    b.match.tell('ding'); c.room.say('hi');
    await wait(300);
    first['messages arrive'] = c.told.join() === 'ding' && b.said.join() === '2:hi';
    b.room.leave();
    first['and once more'] = (await until(() => c.room.host, 3000)) >= 0;
    const t = c.s.t; await wait(300);
    first['alone it goes on'] = c.s.t > t && !c.ended;
    return first;
  },
  'the host crashes': async () => {
    const { group, wait, until } = lab;
    const [a, b, c, d] = await group(4);
    const t = b.match.state().t;
    a.crash();
    const took = await until(() => b.room.host && [c, d].every((x) => x.room.lead === 1), 9000);
    await wait(500);
    return { [`soon (${took} ms)`]: took >= 0, 'one host': [b, c, d].filter((x) => x.room.host).length === 1, 'goes on': d.match.state().t > t, 'nobody ended': ![b, c, d].some((x) => x.ended) };
  },
  'only two, and the host crashes': async () => {
    const { group, until } = lab;
    const [a, b] = await group(2);
    a.crash();
    return { 'the other goes on': (await until(() => b.room.host && b.loads === 1, 9000)) >= 0 };
  },
  'the host sleeps and wakes': async () => {
    const { group, wait, until } = lab;
    const [a, b, c] = await group(3);
    a.freeze();
    const took = await until(() => b.room.host && c.room.lead === 1, 9000);
    const kept = b.room.seats.find((s) => s.id === 0)?.away;
    await wait(1500);
    const t = b.s.t;
    a.go = 3;
    a.thaw();
    const back = await until(() => !a.room.host, 3000);
    await wait(800);
    const s = a.match.state(), at = (d) => d.match.state().all[0].x;
    return { [`after some seconds (${took} ms)`]: took > 4000, 'its seat is kept': kept === true, 'it comes back as a guest': back >= 0 && a.room.lead === 1 && !a.ended, 'with the new state': s.t > t, 'and plays': at(b) > 30 && Math.abs(at(a) - at(b)) < 20, 'one host': [a, b, c].filter((d) => d.room.host).length === 1, 'all are there': c.room.seats.length === 3 && c.room.seats.every((s) => !s.away) };
  },
  'the host sleeps for too long': async () => {
    const { group, wait, until } = lab;
    const [a, b, c] = await group(3);
    a.freeze();
    await until(() => b.room.host, 9000);
    await wait(18000);
    const gone = b.room.seats.map((s) => s.id).join();
    a.thaw();
    return { 'its seat is free': gone === '1,2', 'and it is told': (await until(() => a.ended === 'lost', 4000)) >= 0, 'the others go on': b.room.host && !c.ended };
  },
  'the host is only away for a moment': async () => {
    const { group, wait } = lab;
    const [a, b, c] = await group(3);
    a.freeze(); await wait(3000); a.thaw(); await wait(3500);
    return { 'it stays': a.room.host && b.room.lead === 0 && c.room.lead === 0 && !b.hosts.length };
  },
  'one guest sleeps': async () => {
    const { group, wait } = lab;
    const [a, b, c] = await group(3);
    b.freeze(); await wait(8000); b.thaw(); await wait(2500);
    return { 'nothing changes': a.room.host && b.room.lead === 0 && c.room.lead === 0 && !b.ended };
  },
  'one guest does not reach the host': async () => {
    const { group, part, until, wait } = lab;
    const [a, b, c] = await group(3);
    part(a, b);
    const took = await until(() => b.ended, 25000);
    await wait(500);
    return { 'it is lost': took > 0 && b.ended === 'lost', 'the others keep their host': a.room.host && c.room.lead === 0 && !c.hosts.length };
  },
  'the host is cut off': async () => {
    const { group, part, until } = lab;
    const [a, b, c] = await group(3);
    part(a, b); part(a, c);
    const took = await until(() => b.room.host && c.room.lead === 1, 9000);
    return { 'the others go on': took >= 0, 'and it is told': (await until(() => a.ended === 'lost', 20000)) >= 0 };
  },
  'a guest is cut off': async () => {
    const { group, part, until } = lab;
    const [a, b, c] = await group(3);
    part(b, a); part(b, c);
    return { 'it does not become a host': (await until(() => b.ended === 'lost', 25000)) >= 0 && !b.hosts.length, 'the others go on': a.room.host && c.room.lead === 0 && !c.ended };
  },
  'two guests do not reach each other': async () => {
    const { group, part, until, wait } = lab;
    const [a, b, c, d] = await group(4);
    part(b, c);
    await wait(3500);
    a.crash();
    await until(() => c.ended, 25000);
    return { 'there is one host': [b, c, d].filter((x) => x.room.host && !x.ended).length === 1 && b.room.host && d.room.lead === 1, 'and who cannot reach it is told': c.ended === 'lost' && !b.ended && !d.ended };
  },
  'nobody looks at the game': async () => {
    const { group, until, wait } = lab;
    const [a, b] = await group(2);
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await wait(17000);
    const stays = a.room.host && !b.room.host;
    a.room.leave();
    return { 'the host stays': stays, 'and when it leaves the other one follows': (await until(() => b.room.host && !b.ended, 3000)) >= 0 };
  },
  'a match without load': async () => {
    const { group, until } = lab;
    const [a, b, c] = await group(3, { load: false });
    a.room.leave();
    return { 'ends as before': (await until(() => b.ended === 'left' && c.ended === 'left', 2000)) >= 0 && !b.hosts.length };
  },
  'a room without handover': async () => {
    const { group, until } = lab;
    const [a, b, c] = await group(3, { handover: false });
    const lines = b.r.links.size;
    a.room.leave();
    return { 'ends as before': (await until(() => b.ended === 'left' && c.ended === 'left', 2000)) >= 0, 'guests are not connected': lines === 1 };
  },
  'the host leaves before the round': async () => {
    const { Room, add, meeting, until, wait } = lab;
    const about = meeting(), a = add(await Room.open({ ...about })), code = a.room.code;
    const b = add(await Room.join(code, { ...about })), c = add(await Room.join(code, { ...about }));
    await until(() => b.r.links.get(2)?.open && c.r.links.get(1)?.open, 9000);
    let door = false; b.room.on('door', (on) => { door = on; });
    a.room.leave();
    const took = await until(() => b.room.host && c.room.lead === 1 && door, 5000);
    const d = add(await Room.join(b.room.code, { ...about }));
    await wait(1500);
    const r = { 'another one opens the door': took >= 0 && b.room.code === code, 'somebody new comes in': [b, c, d].every((x) => x.room.seats.length === 3 && x.room.lead === 1), 'and nobody is the host by mistake': !d.room.host };
    for (const x of [b, c, d]) x.begin();
    await wait(500);
    const t = c.match.state()?.t;
    b.room.leave();
    r['a new round is handed on as well'] = (await until(() => [c, d].filter((x) => x.room.host).length === 1 && c.room.lead === d.room.lead, 5000)) >= 0;
    await wait(400);
    r['with its state'] = c.match.state().t > t && d.match.state().t > t;
    return r;
  },
  'chat, with a host that crashes': async () => {
    const { group, wait, until } = lab;
    const [a, b, c, d] = await group(4);
    c.chat.say('one'); a.chat.say('two');
    await until(() => [a, b, c, d].every((x) => x.chat.lines.length === 2), 3000);
    const before = [a, b, c, d].every((x) => x.lines.split(',').sort().join() === '0:two,2:one');
    d.chat.channel = c.chat.channel = 'red';
    await wait(200);
    a.crash();
    c.chat.say('three'); await wait(1000); d.chat.say('four', { channel: true }); await wait(1000); b.chat.say('five');
    await until(() => b.room.host && [c, d].every((x) => x.room.lead === 1), 9000);
    const came = await until(() => c.chat.lines.length === 5 && d.chat.lines.length === 5 && b.chat.lines.length === 4, 3000);
    await wait(500);
    return { 'everybody reads it': before, 'what was said meanwhile comes after all, and once': came >= 0 && [c, d].every((x) => x.lines.split(',').sort().join() === '0:two,1:five,2:one,2:three,3:four'), 'but not to another channel': b.lines.split(',').sort().join() === '0:two,1:five,2:one,2:three' };
  },
  'chat, with a host that sleeps': async () => {
    const { group, wait, until } = lab;
    const [a, b, c] = await group(3);
    a.chat.mute(2);
    a.freeze();
    await wait(1000);
    b.chat.say('gone?'); c.chat.say('yes');
    await wait(1000);
    const alone = b.lines === '1:gone?';
    await until(() => b.room.host && c.room.lead === 1, 9000);
    await wait(1000);
    a.thaw();
    const back = await until(() => a.lines === '1:gone?', 5000);
    a.chat.say('here');
    const again = await until(() => b.lines.endsWith('0:here') && c.lines.endsWith('0:here'), 2000);
    await wait(500);
    return { 'without a host nothing arrives': alone, 'it reads what it missed': back >= 0 && a.chat.lines.length === 2, 'the others read it once': again >= 0 && b.chat.lines.length === 3 && c.chat.lines.length === 3, 'who is blocked stays so': a.chat.muted(2) };
  },
  'chat, who reads what': async () => {
    const { Room, add, group, wait, until, meeting } = lab;
    const about = meeting(), a = add(await Room.open({ ...about })), join = async () => add(await Room.join(a.room.code, { ...about }));
    const b = await join(), c = await join();
    await wait(300);
    const r = {};
    a.chat.channel = b.chat.channel = 'red';
    await wait(200);
    const raw = []; const hear = c.chat.hear.bind(c.chat); c.chat.hear = (f, w) => { raw.push(w); hear(f, w); };
    b.chat.say('psst', { channel: true });
    await until(() => a.lines, 1000); await wait(200);
    r['a line for a channel only goes to those in it'] = a.lines === '1:psst' && !raw.length && a.chat.lines[0].channel === 'red';
    c.chat.channel = '';
    r['without a channel there is nobody to tell'] = c.chat.say('x', { channel: true }) === 'nowhere' && c.chat.say(' \n\u200b ') === 'empty';
    c.chat.quick('go');
    await until(() => a.chat.lines.length === 2 && b.chat.lines.length === 2, 1000);
    r['a quick line is read in the own words'] = a.lines.endsWith('2:go 0') && b.lines.endsWith('2:go 1') && c.lines === '2:go 2' && a.chat.lines[1].quick === 'go';
    b.chat.say('a\n\u202eb' + 'x'.repeat(300) + '👨‍👩‍👧');
    await until(() => a.chat.lines.length === 3, 1000);
    const long = a.chat.lines[2].text;
    r['it is one line, and not too long'] = long.startsWith('a bx') && [...long].length === 120;
    b.chat.say('👨‍👩‍👧 é');
    await until(() => a.chat.lines.length === 4, 1000);
    r['emoji stay whole'] = a.chat.lines[3].text === '👨‍👩‍👧 é';
    const said = Array.from({ length: 6 }, () => a.chat.say('spam'));
    r['too many at once are stopped'] = said.join() === 'ok,ok,ok,ok,ok,soon';
    await wait(1600);
    r['and after a while one may again'] = a.chat.say('spam') === 'ok';
    // A game that was tampered with keeps to nothing.
    const n = b.chat.lines.length;
    for (let i = 0; i < 200; i++) c.room.call('chat', { t: 'line', id: 'z' + i, text: 'flood' });
    for (const bad of [null, 7, {}, { t: 'line' }, { t: 'line', id: {}, text: { a: 1 }, quick: 5, channel: [] }, { t: 'hi' }]) c.room.call('chat', bad);
    await wait(500);
    r['a flood is cut off'] = b.chat.lines.length - n <= 32 && b.chat.lines.length > n;
    b.chat.mute(2);
    r['blocking takes the lines away'] = !b.lines.includes('2:') && b.lines.includes('0:spam');
    c.room.leave();
    await until(() => b.room.seats.length === 2, 2000);
    const d = await join();
    await wait(300);
    d.chat.say('new');
    r['but not those of the next one in that seat'] = d.room.me === 2 && (await until(() => b.lines.endsWith('2:new'), 1000)) >= 0;
    b.room.leave();
    r['after the room nothing is said'] = b.chat.say('x') === 'over' && b.chat.lines.length > 0;
    return r;
  },
  'everything at once': async () => {
    const { group, until, wait } = lab;
    const all = await group(6);
    all[0].crash(); all[1].freeze();
    await wait(100); all[2].room.leave();
    await wait(6500); all[1].thaw();
    const left = [all[1], all[3], all[4], all[5]];
    const ok = await until(() => left.filter((d) => d.room.host).length === 1 && new Set(left.map((d) => d.room.lead)).size === 1, 15000);
    await wait(1000);
    const t = left.map((d) => d.match.state().t);
    return { 'ends with one host': ok >= 0 && !left.some((d) => d.ended), 'and one state': Math.max(...t) - Math.min(...t) < 10 };
  },
};
const browser = await chromium.launch();
try {
  const only = process.argv[2];
  await Promise.all(Object.entries(cases).filter(([n]) => !only || n.includes(only)).map(async ([name, run]) => {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://localhost:${server.address().port}/`);
    try { for (const [what, ok] of Object.entries(await page.evaluate(run))) check(`${name}: ${what}`, ok); } catch (e) { check(name, false, e.message); }
    check(`${name}: no errors`, !errors.length, errors.join(' | '));
    await page.close();
  }));
} finally { await browser.close(); server.close(); }
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
