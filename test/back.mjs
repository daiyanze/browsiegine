// Dropping out and coming back: the seat is kept, the device finds the host again, and two hosts become one.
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
  'two, and the guest is offline': async () => {
    const { group, offline, online, until, wait } = lab;
    const [a, b] = await group(2, { back: 40 });
    b.go = 1; await wait(300);
    offline(b);
    const out = await until(() => b.links.join() === 'false', 9000);
    const gone = await until(() => a.room.seats[1].gone, 20000), t = a.s.t;
    await wait(500);
    const on = a.s.t > t, alone = !a.ended && a.room.host && !b.hosts.length, x = a.s.all[1].x;
    b.chat.say('lost?'); a.chat.say('there?');
    online(b);
    const back = await until(() => b.room.linked, 9000);
    await wait(800);
    return { 'it notices': out > 0, 'its seat is kept': gone >= 0 && a.room.seats.length === 2, 'the host plays on': on && alone, 'it comes back': back >= 0 && b.links.join() === 'false,true' && !a.room.seats[1].gone, 'into the same round': b.room.me === 1 && b.loads === 0 && Math.abs(a.s.t - b.match.state().t) < 10, 'and plays': a.s.all[1].x > x + 20, 'what was said meanwhile arrives': a.lines.includes('1:lost?') && b.lines.includes('0:there?') };
  },
  'two, and the host crashes': async () => {
    const { group, until } = lab;
    const [a, b] = await group(2, { back: 40 });
    const t = b.match.state().t;
    a.crash();
    const took = await until(() => b.room.host && b.room.linked, 12000);
    return { [`the other goes on (${took} ms)`]: took > 0 && b.loads === 1 && b.s.t >= t, 'the seat is kept': b.room.seats[0].gone };
  },
  'two, and the host is offline': async () => {
    const { group, offline, online, until, wait } = lab;
    const [a, b] = await group(2, { back: 60 });
    offline(a);
    const took = await until(() => b.room.host, 25000);
    await wait(1000); b.go = 5; await wait(500);
    online(a);
    const back = await until(() => !a.room.host && a.room.linked, 20000);
    await wait(1000);
    const s = a.match.state();
    return { [`the other goes on (${took} ms)`]: took > 0, [`they are one again (${back} ms)`]: back >= 0 && b.room.host && !a.ended && !b.ended, 'with what the new host has': s.all[1].x > 100 && Math.abs(s.t - b.s.t) < 10, 'and all seats': [a, b].every((d) => d.room.seats.length === 2 && d.room.seats.every((x) => !x.gone)) };
  },
  'the host is cut off': async () => {
    const { group, offline, online, until, wait } = lab;
    const [a, b, c] = await group(3, { back: 60 });
    offline(a);
    const took = await until(() => b.room.host && c.room.lead === 1, 9000);
    const told = await until(() => !a.room.linked, 20000), t = a.s.t;
    await wait(500);
    const still = a.s.t === t;
    online(a);
    const back = await until(() => a.room.linked, 9000);
    await wait(2500);
    return { 'the others go on': took >= 0, 'it stands still': told >= 0 && still, 'it comes back as a guest': back >= 0 && !a.room.host && a.room.lead === 1, 'one host': [a, b, c].filter((d) => d.room.host).length === 1, 'the guests are connected again': !!a.r.links.get(2)?.open && !!c.r.links.get(0)?.open };
  },
  'everybody is offline': async () => {
    const { group, offline, online, until, wait } = lab;
    const all = await group(3, { back: 60 });
    all.forEach(offline);
    await until(() => all.every((d) => !d.room.linked), 25000);
    const t = Math.min(...all.map((d) => d.match.state().t));
    all.forEach(online);
    const one = () => all.every((d) => d.room.linked && d.room.seats.length === 3 && d.room.seats.every((s) => !s.gone)) && all.filter((d) => d.room.host).length === 1 && new Set(all.map((d) => d.room.lead)).size === 1;
    const took = await until(one, 25000);
    await wait(3000);
    const ts = all.map((d) => d.match.state().t);
    return { [`they find each other (${took} ms)`]: took >= 0 && one(), 'and go on': Math.min(...ts) > t && Math.max(...ts) - Math.min(...ts) < 10, 'nobody ended': !all.some((d) => d.ended) };
  },
  'two hosts': async () => {
    const { group, until, wait } = lab;
    const all = await group(4, { back: 60 }), [a, b, c, d] = all;
    // As if each half had not heard the other for a while.
    for (const [x, y] of [[a, b], [a, d], [c, b], [c, d]]) { x.r.links.get(y.room.me).peer.close(); y.r.links.get(x.room.me).peer.close(); x.r.links.delete(y.room.me); y.r.links.delete(x.room.me); }
    b.r.follow();
    const took = await until(() => all.filter((x) => x.room.host).length === 1 && all.every((x) => x.room.linked && x.room.lead === 1 && x.room.seats.every((s) => !s.gone)), 20000);
    await wait(1000);
    return { [`the newer one stays (${took} ms)`]: took >= 0 && b.room.host, 'nobody is lost': !all.some((x) => x.ended) && all.every((x) => x.room.seats.length === 4), 'the door is open': !!b.r.line };
  },
  'one guest does not reach the host': async () => {
    const { group, part, until, wait } = lab;
    const [a, b, c] = await group(3, { back: 40 });
    part(a, b);
    const out = await until(() => !b.room.linked, 15000), back = await until(() => b.room.linked, 9000);
    await wait(1000);
    return { 'it comes in again': out > 0 && back >= 0, 'and the host stays': a.room.host && !b.hosts.length && !c.hosts.length };
  },
  'the host sleeps for long': async () => {
    const { group, until, wait } = lab;
    const [a, b, c] = await group(3, { back: 60 });
    a.freeze();
    await until(() => b.room.host, 9000);
    await wait(18000);
    const kept = b.room.seats[0].gone;
    a.thaw();
    const back = await until(() => !a.room.host && a.room.linked && c.room.seats.every((s) => !s.gone), 9000);
    return { 'its seat is kept': kept, 'and it is back in it': back >= 0 && a.room.me === 0 && !a.ended };
  },
  'offline for too long': async () => {
    const { group, offline, online, until } = lab;
    const [a, b, c] = await group(3, { back: 3 });
    offline(c);
    const told = await until(() => c.ended === 'lost', 20000);
    const free = await until(() => a.room.seats.length === 2, 25000);
    online(c);
    return { 'it is told': told > 0, 'the seat is free': free >= 0 && !a.room.seats.some((s) => s.id === 2), 'the others go on': !a.ended && !b.ended && !b.hosts.length };
  },
  'without another host': async () => {
    const { group, offline, online, until, wait } = lab;
    const [a, b] = await group(2, { back: 40, handover: false, load: false });
    offline(a);
    const out = await until(() => !b.room.linked, 20000);
    await wait(6000);
    const waits = !b.ended && !b.room.host;
    online(a);
    const back = await until(() => b.room.linked, 15000);
    await wait(500);
    const r = { 'the guest waits for the host': out > 0 && waits && b.r.door === '', 'and is back': back >= 0 && a.room.host && Math.abs(a.s.t - b.match.state().t) < 10 };
    a.room.leave();
    r['when the host leaves it is over'] = (await until(() => b.ended === 'left', 2000)) >= 0;
    return r;
  },
  'who may come in': async () => {
    const { Room, add, group, meeting, offline, online, until, wait } = lab;
    const [a, b, c] = await group(3, { back: 40 });
    const about = { ...a.r.about }, why = (p) => p.then(() => 'in', (e) => e.why), r = {};
    r['nobody new in the round'] = (await why(Room.join(a.room.code, about))) === 'closed';
    offline(c);
    await until(() => !c.room.linked, 9000);
    c.r.links.clear(); a.r.drop(a.r.links.get(2), true);
    const key = c.r.mine; c.r.mine = 'guess';
    online(c);
    r['nobody without the secret of the seat'] = (await until(() => c.ended === 'lost', 6000)) >= 0 && a.room.seats[2].gone && !!key;
    a.room.remove(2);
    r['the host can give the seat free'] = (await until(() => b.room.seats.length === 2, 1000)) >= 0;
    b.room.leave();
    r['who leaves is gone at once'] = (await until(() => a.room.seats.length === 1, 1000)) >= 0;
    return r;
  },
  'a new round meanwhile': async () => {
    const { group, offline, online, until, wait } = lab;
    const [a, b, c] = await group(3, { back: 40 });
    offline(c);
    await until(() => a.room.seats[2].gone, 25000);
    for (const d of [a, b]) { d.match.end(); d.begin(true, 7); }
    online(c);
    await until(() => c.room.linked, 9000);
    const says = c.room.round === 7 && b.room.round === 7;
    c.match.end(); c.begin(true, 7);
    await wait(600);
    return { 'it is told which': says, 'and joins it': Math.abs(c.match.state().t - a.s.t) < 10 };
  },
};
const browser = await chromium.launch();
const at = `http://localhost:${server.address().port}/`;
/** Pages that really are loaded anew or closed. */
async function pages() {
  const context = await browser.newContext(), errors = [];
  const open = async () => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(at); return p; };
  const about = '({ game: "pages", version: 1, seats: 4, handover: true, back: 30, meet: lab.tabs })';
  const enter = (p, how) => p.evaluate(`(async () => { const about = ${about}; window.d = lab.add(await lab.Room.${how}); if (d.room.round !== null) d.begin(true, d.room.round); return { me: d.room.me, code: d.room.code, round: d.room.round }; })()`);
  const a = await open(), { code } = await enter(a, 'open(about)');
  const b = await open(); await enter(b, `join("${code}", about)`);
  let c = await open(); await enter(c, `join("${code}", about)`);
  for (const p of [a, b, c]) await p.evaluate(() => d.begin(true, 3));
  await a.waitForTimeout(800);
  const step = (p) => p.evaluate(() => d.match.state()?.t);
  await a.evaluate(() => { d.chat.mute(1); d.s.all[1].x = 500; });
  await b.reload();
  const kept = await a.evaluate(() => d.room.seats[1].gone);
  const again = await enter(b, 'back(about)');
  await b.waitForTimeout(700);
  check('page: loaded anew, its seat is kept', kept && again.me === 1 && again.round === 3);
  check('page: and it is in the round again', Math.abs((await step(a)) - (await step(b))) < 20 && (await b.evaluate(() => d.match.state().all[1].x)) === 500);
  await b.evaluate(() => { d.go = 2; d.chat.say('me again'); });
  await b.waitForTimeout(500);
  check('page: what it does counts', await a.evaluate(() => d.s.all[1].x > 520));
  check('page: who is blocked stays so', await a.evaluate(() => d.chat.muted(1) && !d.chat.lines.length) && await c.evaluate(() => d.lines === '1:me again'));
  await a.reload();
  const old = await enter(a, 'back(about)');
  await a.waitForTimeout(700);
  check('page: a host who loads its page anew is a guest then', old.me === 0 && await b.evaluate(() => d.room.host) && await a.evaluate(() => !d.room.host && d.room.lead === 1) && Math.abs((await step(a)) - (await step(b))) < 20);
  await c.close({ runBeforeUnload: true });
  await a.waitForFunction(() => d.room.seats[2].gone);
  c = await open();
  check('page: closed and opened again, another tab goes on', (await c.evaluate(`lab.Room.before(${about})`)) === code && (await enter(c, 'back(about)')).me === 2);
  const other = await open();
  check('page: but not a second one', (await other.evaluate(`lab.Room.before(${about})`)) === '');
  await c.evaluate(() => d.room.leave());
  await c.reload();
  check('page: whoever left has nothing to go back to', (await c.evaluate(`lab.Room.before(${about})`)) === '' && await a.evaluate(() => d.room.seats.length === 2));
  check('page: no errors', !errors.length, errors.join(' | '));
}
try {
  const only = process.argv[2];
  await Promise.all([...Object.entries(cases).filter(([n]) => !only || n.includes(only)).map(async ([name, run]) => {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(at);
    try { for (const [what, ok] of Object.entries(await page.evaluate(run))) check(`${name}: ${what}`, ok); } catch (e) { check(name, false, e.message); }
    check(`${name}: no errors`, !errors.length, errors.join(' | '));
    await page.close();
  }), !only || 'pages'.includes(only) ? pages().catch((e) => check('page', false, e.message)) : null]);
} finally { await browser.close(); server.close(); }
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
