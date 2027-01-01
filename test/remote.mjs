// A phone as the controller of another screen: `Remotes` and `Handset` in tabs of one browser, with sensors made of numbers,
// then the sample that is swung, and the same with the real service when `services/meet` is installed.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const near = (a, b, by) => Math.abs(a - b) <= by;
const js = (await build({ stdin: { contents: `import { Controls, Motion } from './src'; import { Handset, LanError, Remotes, Room, meetTabs } from './src/lan'; Object.assign(window, { Controls, Handset, LanError, Motion, Remotes, Room, meetTabs });`, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const plain = `<!doctype html><body><button data-b="fire" style="width:200px;height:200px">fire</button><script>${js}</script>`;
const server = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url.startsWith('/swing') ? readFileSync('examples/swing/out/index.html') : plain); }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const at = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const errors = [];
const context = await browser.newContext({ locale: 'en-US', permissions: ['accelerometer', 'gyroscope'] });
/** What a phone feels. `sweep` turns it from one angle to another, and tells the longest time in which nothing was felt: a busy machine stands still at times, and then there was no swing to hear of. */
await context.addInitScript(() => {
  window.lean = (beta, alpha) => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha, beta, gamma: 0 }));
  window.rest = (ms) => new Promise((f) => setTimeout(f, ms));
  window.sweep = async (from, to, ms) => { const t = performance.now(); let last = t, most = 0; for (let k = 0; k < 1;) { await rest(8); const now = performance.now(); most = Math.max(most, now - last); last = now; k = Math.min(1, (now - t) / ms); const s = (1 - Math.cos(k * Math.PI)) / 2; lean(from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s); } await rest(40); lean(...to); await rest(40); lean(...to); return most; };
  window.see = (state) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')); };
});
const open = async (path = '') => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(at + path); return p; };

// ---- the parts ----
const screen = await open();
const show = () => screen.evaluate(async () => {
  window.log = [];
  window.all = await Remotes.open({ game: 't', version: 1, meet: meetTabs(), most: 2, back: 3 });
  for (const e of ['come', 'gone', 'away']) all.on(e, (r) => log.push(`${e} ${r.id}${e === 'away' ? ` ${r.away}` : ''}`));
  all.on('said', (r, d) => log.push(`said ${r.id} ${d}`));
  return all.code;
});
const code = await show();
const join = (p, about = {}) => p.evaluate(async ([code, about]) => {
  window.log = [];
  try {
    const m = new Motion(), o = m.open(); await rest(20); lean(0, 90); await o;
    window.motion = m;
    window.hand = await Handset.join(code, { game: 't', version: 1, meet: meetTabs(), motion: m, back: 5, ...about });
    hand.on('link', (up) => log.push(`link ${up}`)); hand.on('ended', (how) => log.push(`ended ${how}`)); hand.on('said', (d) => log.push(`said ${d}`));
    return hand.id;
  } catch (e) { return e instanceof LanError ? e.why : String(e); }
}, [code, about]);
const until = (p, f, arg, ms = 5000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
const logged = (p) => p.evaluate(() => log.splice(0).join());
const [a, b, c] = [await open(), await open(), await open()];
check('a phone of another game or version does not come in', (await join(a, { game: 'x' })) === 'game' && (await join(a, { version: 2 })) === 'version');
check('two phones have two places', (await join(a, { name: ' Ann\n' })) === 0 && (await join(b)) === 1);
check('and a third has none', (await join(c)) === 'full');
check('the screen hears who came', (await logged(screen)) === 'come 0,come 1' && (await screen.evaluate(() => all.all[0].name)) === 'Ann');

await a.evaluate(() => lean(-15, 90));
check('leaning is a stick', await until(screen, () => all.all[0].tilt.y < -0.4 && all.all[1].tilt.y === 0), JSON.stringify(await screen.evaluate(() => all.all[0].tilt)));
await a.evaluate(() => lean(0, 60));
check('and pointing is an angle', await until(screen, () => Math.abs(all.all[0].point.x - 30) < 0.1));

{
  const t = await screen.evaluate(() => { const r = all.all[0]; r.flush(); r.shaken(); r.swung(); return [r.down('a'), r.hit('a')].join(); });
  await a.evaluate(() => { hand.press('a', true); hand.press('a', false); });
  const hit = await until(screen, () => all.all[0].hit('a') && all.all[0].down('a'));
  const after = await screen.evaluate(() => { const r = all.all[0]; r.flush(); return [r.down('a'), r.hit('a')].join(); });
  check('a press too short to be seen still counts, and once', t === 'false,false' && hit && after === 'false,false', `${t} ${hit} ${after}`);
  await a.evaluate(() => hand.buttons(document.body));
  await a.bringToFront(); await a.mouse.move(80, 80); await a.mouse.down();
  const down = await until(screen, () => all.all[0].down('fire'));
  await screen.evaluate(() => all.all[0].flush());
  const held = await screen.evaluate(() => { const r = all.all[0]; return [r.down('fire'), r.hit('fire')].join(); });
  await a.mouse.up();
  check('a button of the page is held and let go', down && held === 'true,false' && await until(screen, () => !all.all[0].down('fire')), held);
}
{
  await screen.evaluate(() => { window.found = []; const look = () => { const s = all.all[0].swung(); if (s) found.push(s); setTimeout(look, 4); }; look(); });
  let s, still;
  // Once more only when the phone itself stood still in the middle of it, never because of what arrived.
  for (let i = 0; i < 5; i++) {
    // Back to where it began, in one leap that is no swing of anybody's. The leaps before this came within a few
    // milliseconds, which is a very fast swing, and the one tried here would pass for the rest of it or the way back. After half a second they are forgotten.
    await a.evaluate(async () => { await rest(600); lean(0, 90); await rest(100); lean(0, 90); await rest(300); });
    await screen.evaluate(() => { found.length = 0; });
    // One packet that is lost must not take the swing with it.
    still = await a.evaluate(async () => { const { quick } = hand.peer, send = quick.send.bind(quick); let n = 0; quick.send = (d) => { if (++n % 3) send(d); }; const still = await sweep([0, 90], [0, 0], 200); quick.send = send; return still; });
    await a.waitForTimeout(150);
    s = await screen.evaluate(() => found);
    if (still < 50) break;
    console.log(`again: the phone stood still for ${Math.round(still)} ms`);
  }
  check('a swing arrives once, with its way and speed, and soon', s.length === 1 && near(s[0].x, 1, 0.2) && near(s[0].y, 0, 0.2) && s[0].speed > 450 && s[0].ago > 5 && s[0].ago < 120, `${JSON.stringify(s)}, still for ${Math.round(still)} ms`);
}
{
  // The clocks of two devices never agree, so the phone's is put an hour ahead here.
  const t = await a.evaluate(async () => { const real = performance.now.bind(performance); performance.now = () => real() + 3.6e6; try { hand.swing = [99, performance.now() - 40, 1, 0, 600]; hand.report(); } finally { performance.now = real; } return true; });
  await a.waitForTimeout(50);
  const wild = await screen.evaluate(() => found.at(-1).ago);
  check('a clock that leaps does no harm', t && wild >= 0 && wild <= 1000, String(wild));
  // Said once more from a phone whose clock is really another one from the start.
  await c.evaluate(() => { const real = performance.now.bind(performance); performance.now = () => real() + 3.6e6; });
  await screen.evaluate(() => all.remove(all.all[1]));
  check('a phone that is sent away knows', await until(b, () => log.includes('ended removed')));
  check('and its place is free for the next', (await join(c)) === 1);
  await screen.waitForTimeout(600);
  await screen.evaluate(() => { window.other = null; const look = () => { other ??= all.all[1]?.swung() ?? null; if (!other) setTimeout(look, 4); }; look(); });
  await c.evaluate(() => { hand.swing = [5, performance.now() - 40, 0, 1, 600]; hand.report(); });
  await until(screen, () => other);
  const ago = await screen.evaluate(() => other?.ago);
  check('how long ago it was is right for any clock', near(ago, 45, 15), String(ago));
}
{
  await screen.evaluate(() => { all.all[0].say('hi'); }); await a.evaluate(() => hand.say('ho'));
  check('both can say something of their own', await until(a, () => log.includes('said hi')) && await until(screen, () => log.includes('said 0 ho')));
  const t = await screen.evaluate(async () => {
    const r = all.all[0], c = new Controls({ jump: { keys: ['Space'] } }, { on: () => true, more: { move: () => r.tilt, acts: () => r.take() } }), seen = [];
    window.c = c; window.seen = seen; r.take();
    const run = () => { c.read(); if (c.hit('jump')) seen.push('hit'); if (c.down('jump')) seen.push('down'); c.flush(); window.t = setTimeout(run, 16); }; run();
    return seen.length;
  });
  await a.evaluate(async () => { lean(-20, 90); hand.press('jump', true); await rest(150); hand.press('jump', false); });
  await screen.waitForTimeout(100);
  const s = await screen.evaluate(() => { clearTimeout(t); c.close(); return { hits: seen.filter((x) => x === 'hit').length, downs: seen.filter((x) => x === 'down').length, y: c.move.y }; });
  check('through Controls it is like any other device', t === 0 && s.hits === 1 && s.downs > 3, JSON.stringify(s));
}
{
  // Everything about players and hosts stays as it is.
  const r = await screen.evaluate(async () => { const room = await Room.open({ game: 't', version: 1, meet: meetTabs() }), t = [room.seats.length, room.host, room.code !== all.code].join(); room.leave(); return t; });
  check('phones are no players of a room', r === '1,true,true', r);
}
await logged(screen); await logged(a);
{
  await a.evaluate(() => { hand.press('a', true); }); await until(screen, () => all.all[0].down('a'));
  await a.evaluate(() => see('hidden'));
  const away = await until(screen, () => all.all[0].away && !all.all[0].down('a'));
  await a.evaluate(() => see('visible'));
  check('a locked phone is away and lets go of everything, until it is back', away && await until(screen, () => !all.all[0].away) && !(await screen.evaluate(() => all.all[0].down('a'))));
  await logged(screen);
  await a.evaluate(() => hand.peer.pc.close());
  check('one whose connection broke comes back to its place', await until(a, () => log.includes('link true')) && await until(screen, () => all.all[0].key && !all.all[0].away && all.all.length === 2), await logged(a));
  await a.evaluate(() => { lean(0, 90); hand.press('b', true); hand.press('b', false); });
  check('and works as before', await until(screen, () => all.all[0].hit('b')) && !/come|gone/.test(await logged(screen)));
  await a.reload();
  check('a page that is loaded anew has its place back', (await join(a)) === 0 && !/come|gone/.test(await logged(screen)));
}
{
  await screen.evaluate(() => all.lock());
  check('locked, nobody new comes in', (await join(b)) === 'closed');
  await screen.reload();
  const again = await show();
  check('the screen keeps its code when its page is loaded anew, and the phones find it', again === code && await until(screen, () => all.all.length === 2, null, 9000), `${again} ${code}`);
  await c.evaluate(() => hand.leave());
  check('one who leaves is gone at once', await until(screen, () => all.all.length === 1, null, 1000));
  await a.evaluate(() => see('hidden'));
  check('one who stays away for too long is gone, too', await until(screen, () => all.all.length === 0, null, 6000));
  await screen.evaluate(() => all.close());
}
for (const p of [screen, a, b, c]) await p.close();
check('nothing went wrong', !errors.length, errors.join(' | '));

// ---- the sample ----
const real = existsSync('services/meet/node_modules/.bin/wrangler');
const service = real && spawn('node_modules/.bin/wrangler', ['dev', '--ip', '127.0.0.1', '--port', '8798'], { cwd: 'services/meet', stdio: ['ignore', 'pipe', 'pipe'], detached: true });
if (service) await new Promise((yes, no) => { service.stdout.on('data', (d) => /Ready on/.test(d) && yes()); setTimeout(() => no(new Error('the service did not start')), 40000).unref(); });
else console.log('SKIP  services/meet is not installed');
for (const [how, where] of [['in tabs', `${at}swing?meet=tabs`], ...(real ? [['with the service', 'http://localhost:8798/swing/']] : [])]) try {
  errors.length = 0;
  const tv = await context.newPage(), hand = await context.newPage();
  for (const p of [tv, hand]) p.on('pageerror', (e) => errors.push(e.message));
  await tv.goto(where);
  await tv.waitForFunction(() => window.swing?.remotes.code);
  await hand.goto(`${where}#${await tv.locator('#code').textContent()}`);
  await hand.evaluate(() => { setInterval(() => { if (!window.busy) lean(0, 90); }, 50); });
  await hand.click('#join');
  await hand.waitForSelector('#hit:visible', { timeout: 15000 });
  check(`${how}: the phone is in, and the court is free`, await tv.locator('#invite').isHidden());
  await hand.click('#level');
  await hand.click('#hit');
  await tv.waitForFunction(() => swing.state().ball, null, { timeout: 3000 });
  if (process.argv[2]) await tv.waitForTimeout(700).then(() => tv.screenshot({ path: `${process.argv[2]}/court.png` }));
  // The fastest moment of the swing is to be the one in which the ball is there.
  const left = await tv.evaluate(() => swing.state().ball.till - performance.now());
  await hand.waitForTimeout(Math.max(0, left - 100));
  await hand.evaluate(async () => { window.busy = true; await sweep([0, 90], [0, 0], 200); });
  const s = await tv.evaluate(() => ({ score: swing.state().score, seen: swing.seen, told: document.getElementById('told').textContent }));
  check(`${how}: a swing in time hits the ball`, s.score === 1 && s.seen.length === 1 && Math.abs(s.seen[0].off) < 150, JSON.stringify(s));
  console.log(`      swing to screen ${Math.round(s.seen[0]?.late)} ms, off by ${Math.round(s.seen[0]?.off)} ms`);
  if (process.argv[2]) await hand.setViewportSize({ width: 390, height: 780 }).then(() => hand.screenshot({ path: `${process.argv[2]}/phone.png` }));
  if (how === 'in tabs') {
    await hand.evaluate(async () => { await sweep([0, 0], [0, 90], 700); });
    await tv.click('#test');
    const WAYS = { left: [0, 160], right: [0, 20], up: [75, 90], down: [-75, 90] };
    for (let i = 0; i < 12; i++) {
      await tv.waitForFunction((i) => swing.state().test?.at === i, i, { timeout: 6000 });
      const to = WAYS[await tv.evaluate((i) => swing.state().test.asks[i], i)];
      await hand.evaluate(async (to) => { await rest(100); await sweep([0, 90], to, 160); await sweep(to, [0, 90], 600); }, to);
    }
    await tv.waitForSelector('#result:visible', { timeout: 9000 });
    const text = await tv.locator('#result pre').textContent();
    check('in tabs: the test finds every swing and its way', /noticed: 12 \/ 12/.test(text) && /way: 12 \/ 12/.test(text) && /many: 0, while held still: 0/.test(text), text);
    const [file] = await Promise.all([tv.waitForEvent('download'), tv.click('#save')]), saved = JSON.parse(readFileSync(await file.path(), 'utf8'));
    check('in tabs: and what the phone felt can be kept', saved.rows.length > 500 && saved.asks.length === 12 && saved.swings.length === 12, [saved.rows.length, saved.asks.length, saved.swings.length].join());
    if (process.argv[2]) await tv.screenshot({ path: `${process.argv[2]}/result.png` });
    await tv.click('#done');
  }
  await tv.click('#other');
  check(`${how}: another phone can take over`, await tv.locator('#invite').isVisible() && await hand.waitForSelector('#join:visible', { timeout: 3000 }).then(() => true, () => false));
  if (process.argv[2]) await tv.screenshot({ path: `${process.argv[2]}/invite.png` });
  check(`${how}: no errors`, !errors.length, errors.join(' | '));
  await tv.close(); await hand.close();
} catch (e) { check(`${how}: the sample runs through`, false, e.message); }
await browser.close();
server.close();
if (service) process.kill(-service.pid);
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
