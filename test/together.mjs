// Mods in a room: the host picks and everybody is asked, or everybody brings the same. Late ones, those who are
// back and new hosts have them too, and a match runs inside of the frames. `bun test/together.mjs frame` runs some.
import { build } from 'esbuild';
import { createServer } from 'node:http';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const js = (await build({ entryPoints: ['test/together-page.ts'], bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><meta charset="utf-8"><body><script>${js.replaceAll('</script', '<\\/script')}</script>`); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const cases = {
  'the host picks': async () => {
    const { crew, mod, until, wait, meeting, Room, add, withMods, why } = t, r = {};
    const [a, b, c] = await crew(3, { alone: ['list'] });
    r['without mods everybody is ready'] = [a, b, c].every((d) => d.m.ready && !d.m.stamp && !d.m.files.length);
    a.m.set([mod('fast', 9), mod('big', 2, { map: { size: 3 } })]);
    r['the host waits'] = !a.m.ready && a.m.mine === 'yes' && a.m.of(1) === 'asked';
    await until(() => b.m.mine === 'asked' && c.m.mine === 'asked', 2000);
    r['the others are asked, and see what for'] = b.m.list.map((m) => m.name.en).join() === 'The fast,The big' && !b.m.files.length && b.seen > 0;
    b.m.agree();
    await wait(100);
    r['everybody sees who has agreed'] = [a, b, c].every((d) => d.m.of(1) === 'yes' && d.m.of(2) === 'asked' && !d.m.ready);
    c.m.refuse();
    await wait(100);
    r['a no is seen and holds nobody up for good'] = a.m.of(2) === 'no' && !a.m.ready && !c.m.files.length && a.room.seats.length === 3;
    c.m.agree();
    await wait(100);
    r['whoever thinks better of it can say yes'] = [a, b, c].every((d) => d.m.ready && d.m.stamp === a.m.stamp && JSON.stringify(d.m.files) === JSON.stringify(a.m.files) && d.m.files.length === 2);
    const late = withMods(add(await Room.join(a.room.code, { ...a.r.about })), { alone: ['list'] });
    r['one who comes later is asked too'] = (await until(() => late.m.mine === 'asked' && !a.m.ready, 2000)) >= 0;
    late.m.refuse();
    await wait(100);
    r['and knows what the others have said'] = late.m.of(0) === 'yes' && late.m.of(1) === 'yes' && b.m.of(3) === 'no';
    a.m.set([]);
    await wait(100);
    r['without mods it goes on for all'] = [a, b, c, late].every((d) => d.m.ready && !d.m.list.length);
    a.m.set([mod('big', 2, { map: { size: 3 } }), mod('fast', 9)]);
    await wait(100);
    r['another order is asked for anew'] = b.m.mine === 'asked';
    a.m.set([mod('fast', 9), mod('big', 2, { map: { size: 3 } })]);
    await wait(100);
    r['what was agreed to is not asked again'] = b.m.mine === 'yes';
    r['a guest cannot pick'] = /only the host/.test(why(() => b.m.set([])));
    a.begin();
    r['nor anybody in a match'] = /match is on/.test(why(() => a.m.set([])));
    return r;
  },
  'what is not taken': async () => {
    const { crew, mod, modFile, until, wait, why } = t, r = {};
    const [a, b] = await crew(2, { alone: ['list'], most: 60000 });
    const bad = (...f) => { try { a.m.set(f); return ''; } catch (e) { return e.problems.map((p) => [p.mod, p.at, p.line].filter(Boolean).join(':')).join(); } };
    r['scripts, wrong values, parts for one alone, twice the same, broken ones and too much'] = [bad(modFile('a.js', 'x')), bad(mod('aa', 99)), bad(mod('aa', 5, { list: { n: 1 } })), bad(mod('aa'), mod('aa')), bad(modFile('b.json', '{\n"a": 1,,}')), bad(modFile('c.json', ' '.repeat(6e4) + '{}'))].join(' ') === 'a.js aa.json:speed aa.json:list aa.json:id b.json:2 ';
    r['and then nothing has changed'] = !a.m.stamp && a.m.ready;
    // Much of what JSON makes longer, in many pieces.
    const long = modFile('long.json', mod('long').text.replace('{', `{${'\n\t'.repeat(29000)}`));
    a.m.set([long]);
    r['a long one comes whole'] = (await until(() => b.m.mine === 'asked', 3000)) >= 0 && (b.m.agree(), b.m.files[0].text === long.text);
    // A game that was changed.
    const forge = (files, s = 'fake') => a.room.call('mods', { t: 'pick', s, i: 0, n: 1, d: JSON.stringify(files) });
    let i = 0;
    for (const [what, files] of [['a script', [['a.js', 'alert(1)']]], ['another content', [['a.json', mod('aa').text]]], ['nonsense', { x: 1 }]]) {
      forge(files, `fake${i++}`);
      await wait(80);
      r[`a changed host that sends ${what}`] = b.m.mine === 'bad' && !b.m.files.length && b.m.problems.length === 1 && a.m.of(1) !== 'yes';
    }
    const was = a.m.stamp;
    b.room.call('mods', { t: 'pick', s: 'x', i: 0, n: 1, d: '[]' }); b.room.call('mods', { t: 'now', s: '' }); b.room.call('mods', null); b.room.call('mods', { t: 'hi', has: 'x' });
    await wait(80);
    r['a guest cannot change what the host has'] = a.m.stamp === was;
    r['nobody fell over'] = !a.ended && !b.ended;
    return r;
  },
  'back again': async () => {
    const { crew, mod, offline, online, until, wait } = t, r = {};
    const [a, b, c] = await crew(3, {}, { back: 40 });
    a.m.set([mod('fast')]);
    await until(() => b.m.mine === 'asked' && c.m.mine === 'asked', 2000);
    b.m.agree(); c.m.agree();
    await wait(100);
    for (const d of [a, b, c]) d.begin();
    offline(c);
    await until(() => a.room.seats[2].gone && !c.room.linked, 25000);
    r['those who dropped out are not waited for'] = a.m.ready;
    online(c);
    await until(() => c.room.linked, 9000);
    await wait(200);
    r['back in the match with the same mods, and not asked'] = c.m.mine === 'yes' && a.m.of(2) === 'yes' && a.m.ready && c.m.ready;
    offline(c);
    await until(() => a.room.seats[2].gone && !c.room.linked, 25000);
    a.match.end();
    a.m.set([mod('slow', 1)]);
    online(c);
    await until(() => c.room.linked, 9000);
    r['what has changed meanwhile is asked'] = (await until(() => c.m.mine === 'asked' && c.m.list[0].id === 'slow', 2000)) >= 0;
    offline(b);
    await until(() => a.room.seats[1].gone && !b.room.linked, 25000);
    a.m.set([]);
    online(b);
    await until(() => b.room.linked, 9000);
    r['or gone'] = (await until(() => !b.m.stamp && b.m.ready, 2000)) >= 0;
    return r;
  },
  'another host': async () => {
    const { crew, mod, until, wait, Room, add, withMods } = t, r = {};
    const [a, b, c] = await crew(3);
    a.m.set([mod('fast')]);
    await until(() => b.m.mine === 'asked' && c.m.mine === 'asked', 2000);
    c.m.agree();
    await wait(100);
    // The last word of the old one reaches only one of them.
    c.r.parts.get('mods').heard(0, { t: 'now', s: '' });
    a.room.leave();
    await until(() => b.room.host && c.room.lead === 1, 5000);
    r['has what the last one had, and so have all'] = (await until(() => c.m.stamp === b.m.stamp && !!c.m.stamp && c.m.mine === 'yes', 2000)) >= 0;
    r['is still asked itself'] = b.m.mine === 'asked' && !b.m.ready;
    b.m.agree();
    r['then all are ready'] = (await until(() => b.m.ready && c.m.ready, 2000)) >= 0;
    await until(() => b.r.line, 5000);
    // It gets the seat of the one who left, but has a page of its own.
    sessionStorage.clear();
    const late = withMods(add(await Room.join(b.room.code, { ...b.r.about })));
    r['hands it to who comes later'] = (await until(() => late.m.mine === 'asked' && late.m.list[0].id === 'fast', 2000)) >= 0;
    b.m.set([mod('slow', 1)]);
    r['and can pick'] = (await until(() => c.m.list[0]?.id === 'slow' && late.m.list[0]?.id === 'slow', 2000)) >= 0;
    return r;
  },
  'everybody brings their own': async () => {
    const { Room, SharedMods, KIND, add, group, meeting, mod, modFile, until, wait, withMods, why } = t, r = {};
    const about = meeting(true, 40), a = withMods(add(await Room.open({ ...about })), { own: [mod('fast', 9), mod('big', 2)] });
    const join = async (own) => withMods(add(await Room.join(a.room.code, { ...about })), { own });
    // The same in another order, with other spaces and another order of the keys.
    const b = await join([mod('big', 2), modFile('other name.json', JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(mod('fast', 9).text)).reverse()), null, 2))]);
    r['the same ones are in'] = (await until(() => a.m.ready && b.m.ready && a.m.of(1) === 'yes', 3000)) >= 0 && a.m.stamp === b.m.stamp;
    r['in the same order everywhere'] = [a, b].every((d) => d.m.files.map((f) => JSON.parse(f.text).id).join() === 'big,fast') && b.m.mine === 'yes';
    const c = await join([mod('fast', 8), modFile('big.json', mod('big', 2).text.replace('1.0.0', '1.1.0')), mod('more')]);
    r['others are not'] = (await until(() => c.ended === 'removed', 3000)) >= 0 && (await until(() => a.room.seats.length === 2, 2000)) >= 0;
    r['and see in what they differ'] = c.m.differs.map((d) => `${d.id} ${d.why} ${d.mine} ${d.theirs}`).join() === 'big version 1.1.0 1.0.0,fast changed 1.0.0 1.0.0,more extra 1.0.0 undefined';
    const d = await join([]);
    r['nor is one without any'] = (await until(() => d.ended === 'removed', 3000)) >= 0 && d.m.differs.every((x) => x.why === 'missing') && d.m.differs.length === 2 && d.m.differs[0].name === 'The big';
    r['nobody can pick here'] = /their own/.test(why(() => a.m.set([])));
    r['wrong ones are told at once'] = /speed/.test(why(() => new SharedMods(b.room, { kind: KIND, own: [mod('fast', 99)] })));
    a.room.leave();
    await until(() => b.room.host, 5000);
    await until(() => b.r.line, 5000);
    const e = await join([mod('fast', 1)]);
    r['a new host looks as well'] = (await until(() => e.ended === 'removed', 3000)) >= 0 && b.m.ready;
    return r;
  },
  'a match in frames': async () => {
    const { ModFrame, crew, mod, script, shareRoom, until, wait } = t, r = {};
    const [a, b, c] = await crew(3);
    a.m.set([mod('fast', 7)]);
    await until(() => b.m.mine === 'asked' && c.m.mine === 'asked', 2000);
    b.m.agree(); c.m.agree();
    await until(() => a.m.ready, 2000);
    for (const d of [a, b, c]) {
      const box = document.createElement('div');
      document.body.append(box);
      Object.assign(d, { heard: [], wrong: [], look: null, took: [] });
      d.frame = new ModFrame(box, { script, mods: d.m.files, onProblem: (p) => d.wrong.push(p.text), onSay: (m) => { d.heard.push(m); if (m.look) d.look = m.look; if (m.ping) d.frame.tell({ pong: 1 }); if (m.took !== undefined) d.took.push(m.took); } });
      d.unshare = shareRoom(d.frame, d.room);
    }
    const look = async (d) => { d.look = null; d.frame.tell({ look: 1 }); await until(() => d.look, 2000); return d.look; };
    await until(() => [a, b, c].every((d) => d.heard.includes('up')), 8000);
    b.frame.tell({ go: 2 });
    await wait(1500);
    const [x, y] = [await look(a), await look(b)];
    r['the host runs the rules with the mod'] = x.is && x.host && x.seats === 3 && x.s.all[0].x > 100 && x.s.all[0].x % 7 === 0;
    r['the guests see it'] = !y.host && y.lead === 0 && Math.abs(y.s.t - x.s.t) < 25 && y.s.all[1].x > y.s.all[0].x;
    r['the page knows of the round'] = a.room.round === 4 && b.room.round === 4;
    a.frame.tell({ tell: 'bang' });
    r['what is told arrives'] = (await until(() => [a, b, c].every((d) => d.heard.some((h) => h.told === 'bang')), 2000)) >= 0;
    b.frame.tell({ cheat: 1 }); a.frame.tell({ cheat: 1 });
    await wait(400);
    r['a frame cannot speak for the room'] = [a, b, c].every((d) => !d.ended && !d.said.length && d.room.lead === 0 && d.room.seats.length === 3);
    for (let i = 0; i < 40; i++) { b.frame.tell({ ping: 1 }); await wait(10); }
    await until(() => b.took.length === 40, 2000);
    const took = b.took.sort((x, y) => x - y)[20];
    r['every word through the page is answered'] = b.took.length === 40;
    r[`the way through the page is short (${took.toFixed(2)} ms there and back)`] = took < 5;
    const before = (await look(a)).s;
    a.frame.stop(); a.room.leave();
    await until(() => b.room.host, 5000);
    await wait(800);
    const [z, w] = [await look(b), await look(c)];
    r['when the host goes, a frame takes over'] = z.host && z.s.t > before.t && z.s.all[0].x >= before.all[0].x && z.heard.includes('host1');
    r['and the others follow it'] = w.lead === 1 && w.seats === 2 && Math.abs(w.s.t - z.s.t) < 25 && w.heard.includes('host1');
    c.frame.stop();
    r['without its frame a room has no round'] = c.r.own === null && !c.ended;
    b.room.leave();
    r['the frame hears the end of its own room'] = !b.wrong.length && !c.wrong.length;
    return r;
  },
};
const browser = await chromium.launch(), at = `http://localhost:${server.address().port}/`;
try {
  const only = process.argv[2];
  await Promise.all(Object.entries(cases).filter(([n]) => !only || n.includes(only)).map(async ([name, run]) => {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(at);
    try { for (const [what, ok] of Object.entries(await page.evaluate(run))) check(`${name}: ${what}`, ok); } catch (e) { check(name, false, e.message); }
    check(`${name}: no errors`, !errors.length, errors.join(' | '));
    await page.close();
  }));
  if (!only || 'page'.includes(only)) {
    // A page that is loaded anew: a player who has agreed goes back into the round and is not asked twice.
    const p = await browser.newPage();
    await p.goto(at);
    const [first, again] = await p.evaluate(async () => {
      const [a, b] = await t.crew(2);
      a.m.set([t.mod('fast')]);
      await t.until(() => b.m.mine === 'asked', 2000);
      const first = b.m.mine;
      b.m.agree();
      return [first, b.m.mine];
    });
    await p.reload();
    const back = await p.evaluate(async () => { const [a, b] = await t.crew(2); a.m.set([t.mod('fast')]); await t.until(() => !!b.m.stamp, 2000); return b.m.mine; });
    check('page: loaded anew, nobody is asked twice', first === 'asked' && again === 'yes' && back === 'yes', `${first} ${again} ${back}`);
    await p.close();
  }
} finally { await browser.close(); server.close(); }
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
