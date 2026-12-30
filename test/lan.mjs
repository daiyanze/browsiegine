// Playing together: how states are sent, then the sample for two in a browser, without a service,
// and with the real one when `services/meet` is installed. `parts` runs only what needs no browser.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import jsqr from 'jsqr';
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const load = async (f) => import('data:text/javascript;base64,' + Buffer.from((await build({ entryPoints: [f], bundle: true, format: 'esm', write: false })).outputFiles[0].contents).toString('base64'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const { copy, diff, patch, blend, swap, carry, ahead } = await load('src/lan/patch.ts');
{
  let n = 7;
  const rnd = (k) => { n = (n * 48271) % 2147483647; return n % k; };
  const any = (d) => { const k = rnd(d > 3 ? 4 : 7); return k === 0 ? rnd(1000) / 8 : k === 1 ? 'text' + rnd(5) : k === 2 ? null : k === 3 ? !!rnd(2) : k < 6 ? Object.fromEntries(Array.from({ length: rnd(5) }, () => ['k' + rnd(6), any(d + 1)])) : Array.from({ length: rnd(5) }, () => any(d + 1)); };
  const change = (v, d = 0) => { if (rnd(4) === 0) return any(d); if (Array.isArray(v)) { const o = v.map((x) => (rnd(3) ? x : change(x, d + 1))); if (rnd(3) === 0) o.splice(rnd(o.length + 1), rnd(2), any(d)); return o; } if (v && typeof v === 'object') { const o = { ...v }; for (const k in o) if (!rnd(3)) o[k] = change(o[k], d + 1); else if (!rnd(5)) delete o[k]; if (!rnd(3)) o['k' + rnd(9)] = any(d); return o; } return v; };
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  let bad = 0, v = any(0);
  for (let i = 0; i < 5000; i++) {
    const w = copy(change(v)), was = JSON.stringify(v), d = JSON.parse(JSON.stringify({ d: diff(v, w) })).d;
    if (!same(sorted(patch(v, d)), sorted(w)) || JSON.stringify(v) !== was) bad++;
    v = i % 40 ? w : any(0);
  }
  check('a change turns the old state into the new one', bad === 0, `${bad} of 5000 wrong`);
  check('what did not change is not sent', diff({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }) === undefined && same(diff({ a: 1, b: { c: 1, d: 2 } }, { a: 1, b: { c: 1, d: 3 } }), { b: { d: 3 } }));
  check('a change cannot reach into the page', (patch({}, JSON.parse('{"__proto__":{"bad":1}}')), {}.bad === undefined));
  const mid = blend({ l: [{ id: 1, x: 0, n: 1 }, { id: 2, x: 10, a: 3 }] }, { l: [{ id: 2, x: 20, a: -3 }, { id: 3, x: 5 }] }, 0.5, { glide: ['x'], turn: ['a'] }).l;
  check('things glide by their id, angles the short way, the rest jumps', mid[0].x === 15 && Math.abs(Math.abs(mid[0].a) - Math.PI) < 0.01 && mid[1].x === 5);
  const old = { a: [{ p: 1 }, { p: 2 }], b: { c: 3 } }, now = swap(old, old.a[1], { p: 9 });
  check('one part is swapped, and the old state stays', same(now, { a: [{ p: 1 }, { p: 9 }], b: { c: 3 } }) && old.a[1].p === 2 && now.b === old.b);
  check('what is left of a way over', same(carry({ x: 10, n: 1, at: { x: 5 } }, { x: 4, n: 7, at: { x: 900 } }, { x: 0, n: 1, at: { x: 0 } }, 0.5, { glide: ['x'], leap: 100 }), { x: 12, n: 1, at: { x: 5 } }));
  const at = (x, a = 0) => ({ l: [{ id: 1, x, a }] }), on = (...x) => ahead(at(x[2]), at(x[1]), at(x[0]), 1, 1, 2, { glide: ['x'] }).l[0].x;
  check('what moves goes on for a moment, but not after a start, a bounce or a leap', on(0, 5, 10) === 20 && on(0, 0, 10) === 10 && on(0, 10, 5) === 5 && on(0, 1, 900) === 902);
  check('and an angle goes the short way round', Math.abs(ahead(at(0, -3.1), at(0, 3.1), at(0, 3.0), 1, 1, 1, { turn: ['a'] }).l[0].a + 3.0168) < 0.001);
  check('a leap is not a glide', blend({ x: 0 }, { x: 900 }, 0.5, { glide: ['x'], leap: 100 }).x === 900);
}
{
  const { isLocal } = await load('src/lan/peer.ts');
  const yes = ['192.168.1.4', '10.0.0.1', '172.20.1.1', '169.254.3.3', 'fd00::1', 'fe80::1%en0', 'ab-12.local', '::1'];
  const no = ['8.8.8.8', '172.32.0.1', '100.64.0.1', '2001:db8::1', 'example.com', '', '192.168.1.4.example.com', '1.10.0.0.1'];
  check('only local addresses are local', yes.every(isLocal) && !no.some(isLocal), [...yes.filter((a) => !isLocal(a)), ...no.filter(isLocal)].join());
}
{
  const { qr } = await load('src/lan/qr.ts');
  const bad = [];
  for (let n = 1; n <= 213; n += n < 20 ? 1 : 7) {
    const text = `https://example.com/play.html#K7QM${'x'.repeat(250)}`.slice(0, n);
    const cells = qr(text), k = 4, size = (cells.length + 8) * k, data = new Uint8ClampedArray(size * size * 4).fill(255);
    cells.forEach((row, y) => row.forEach((on, x) => { if (on) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const p = (((y + 4) * k + i) * size + (x + 4) * k + j) * 4; data[p] = data[p + 1] = data[p + 2] = 0; } }));
    if (jsqr(data, size, size)?.data !== text) bad.push(n);
  }
  check('codes can be read, up to 213 bytes', !bad.length, bad.join());
  let threw = false; try { qr('x'.repeat(214)); } catch { threw = true; }
  check('and longer ones are refused', threw);
}
if (process.argv[2] !== 'parts') {
  const real = existsSync('services/meet/node_modules/.bin/wrangler');
  const html = readFileSync('examples/duo/out/index.html');
  const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const at = `http://localhost:${server.address().port}/`;
  const service = real && spawn('node_modules/.bin/wrangler', ['dev', '--ip', '127.0.0.1', '--port', '8799'], { cwd: 'services/meet', stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (service) await new Promise((yes, no) => { service.stdout.on('data', (d) => /Ready on/.test(d) && yes()); setTimeout(() => no(new Error('the service did not start')), 40000).unref(); });
  else console.log('SKIP  services/meet is not installed');
  const browser = await chromium.launch();
  try {
    for (const [how, where] of [['tabs', 'tabs'], ...(real ? [['service', 'http://127.0.0.1:8799']] : [])]) {
      const context = await browser.newContext({ locale: 'en-US' });
      const errors = [];
      const open = async (hash = '') => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${at}?meet=${encodeURIComponent(where)}${hash}`); return p; };
      const text = (p, id) => p.locator('#' + id).textContent();
      const host = await open();
      await host.click('#open');
      await host.waitForSelector('body[data-at=lobby]');
      const code = await text(host, 'code');
      check(`${how}: a room has a code`, /^[A-Z0-9]{4}$/.test(code), code);
      const lost = await open();
      await lost.fill('#typed', 'zz9z'); await lost.click('#join button');
      await lost.waitForFunction(() => /no room/.test(document.getElementById('note').textContent));
      check(`${how}: a wrong code is told apart`, true);
      const guest = await open('#' + code);
      await guest.click('#join button');
      await guest.waitForSelector('body[data-at=lobby]', { timeout: 15000 });
      await host.waitForFunction(() => document.querySelectorAll('#seats li').length === 2);
      await lost.fill('#typed', code.toLowerCase()); await lost.click('#join button');
      await lost.waitForSelector('body[data-at=lobby]', { timeout: 15000 });
      check(`${how}: two came in, everybody sees everybody`, (await Promise.all([host, guest, lost].map((p) => p.locator('#seats li').count()))).join() === '3,3,3');
      await lost.click('#leave');
      await host.waitForFunction(() => document.querySelectorAll('#seats li').length === 2);
      check(`${how}: and one left again`, await guest.locator('#seats li').count() === 2);
      await host.click('#begin');
      await guest.waitForSelector('body[data-at=play]');
      const own = (p) => p.evaluate(() => { const { me, state: s } = duo(), q = s?.players.find((q) => q.id === me); return q && { ...q, stars: s.stars, all: s.players.map((q) => q.score).join() }; });
      const read = async (p) => (await own(p)).all;
      await guest.waitForFunction(() => duo().state);
      const before = await own(guest);
      await guest.keyboard.down('KeyD');
      await guest.waitForFunction((x) => { const { me, state: s } = duo(); return s.players.find((q) => q.id === me).x > x + 150; }, before.x, { timeout: 5000 });
      check(`${how}: what a guest does moves its own player, on its own screen`, true);
      await guest.keyboard.up('KeyD');
      const late = await open('#' + code);
      await late.click('#join button');
      await late.waitForFunction(() => /no room|begun/.test(document.getElementById('note').textContent), null, { timeout: 15000 });
      check(`${how}: nobody comes in after the beginning`, true);
      // Each goes for the nearest star until it has one. What it sees is `late`, so it looks ahead by as much.
      const hunt = async (p, late) => {
        let held = [];
        for (let i = 0; i < 200; i++) {
          const q = await own(p);
          if (q.score) break;
          const t = q.stars.map((t) => [t.x - q.x - q.vx * late, t.y - q.y - q.vy * late]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0];
          const now = [Math.abs(t[0]) > 12 && (t[0] > 0 ? 'KeyD' : 'KeyA'), Math.abs(t[1]) > 12 && (t[1] > 0 ? 'KeyS' : 'KeyW')].filter(Boolean);
          for (const k of held) if (!now.includes(k)) await p.keyboard.up(k);
          for (const k of now) if (!held.includes(k)) await p.keyboard.down(k);
          held = now;
          await p.waitForTimeout(25);
        }
        for (const k of held) await p.keyboard.up(k);
      };
      await Promise.all([hunt(host, 0.08), hunt(guest, 0.08)]);
      await host.waitForTimeout(400);
      check(`${how}: both have a star, and see the same score`, /^[1-9]\d*,[1-9]/.test(await read(host)) && (await read(host)) === (await read(guest)), `${await read(host)} and ${await read(guest)}`);
      await host.click('#out', { force: true }).catch(() => {});
      await host.close();
      await guest.waitForSelector('body[data-at=start]', { timeout: 20000 });
      check(`${how}: the round ends when the host leaves`, /host/.test(await text(guest, 'note')), await text(guest, 'note'));
      check(`${how}: no errors`, !errors.length, errors.join(' | '));
      await context.close();
    }
  } catch (e) { check('the sample runs through', false, e.message); }
  finally { await browser.close(); server.close(); if (service) process.kill(-service.pid); }
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
