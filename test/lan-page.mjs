// Whether the page that measures a Wi-Fi, test/phone/lan.ts, goes from the room to a result, with three devices and some who are
// made up. How late things are on one machine does not matter here. Build the docs first.
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');
let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const server = createServer((q, a) => { const at = new URL(q.url, 'http://x').pathname; try { const b = readFileSync(`docs/out${at}`); a.writeHead(200, { 'content-type': at.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }); a.end(b); } catch { a.writeHead(404); a.end(); } });
await new Promise((f) => server.listen(0, f));
const url = `http://localhost:${server.address().port}/lan.html?meet=tabs&secs=2&levels=4,6`;
mkdirSync('test/out', { recursive: true });

const browser = await chromium.launch(), wrong = [];
const context = await browser.newContext({ viewport: { width: 390, height: 780 }, locale: 'zh-CN' });
const open = async (at) => { const p = await context.newPage(); p.on('pageerror', (e) => wrong.push(String(e))); await p.goto(at); return p; };
try {
  const host = await open(url);
  await host.click('#open');
  await host.waitForFunction(() => document.querySelector('#code').textContent);
  await host.screenshot({ path: 'test/out/lan-room.png', fullPage: true });
  check('alone there is nothing to begin', await host.isDisabled('#go'));
  const code = await host.textContent('#code'), guests = [await open(`${url}#${code}`), await open(url)];
  await guests[1].fill('#typed', code.toLowerCase());
  await guests[1].click('#enter');
  await host.waitForFunction(() => document.querySelectorAll('#who li').length === 3);
  await host.selectOption('#most', '6');
  await host.click('#go');
  for (const p of [host, ...guests]) await p.waitForFunction(() => document.body.dataset.done, null, { timeout: 90000 });
  const raw = await host.textContent('#raw'), rows = raw.split('\n').slice(2).map((l) => l.split(' '));
  const sizes = (hz) => [...new Set(rows.filter((r) => +r[1] === hz).map((r) => +r[0]))].join();
  check('every size is measured, 60 and 30 times a second', sizes(60) === '3,4,6' && sizes(30) === '3,4,6', raw);
  check('and everybody in it says what they saw', [3, 4, 6].every((n) => rows.filter((r) => +r[0] === n && r[1] === '60').length === n), raw);
  const auto = rows.filter((r) => r[1] === 'auto');
  check('the largest size once more, where the match decides', auto.length === 6 && auto.every((r) => r[0] === '6') && auto.filter((r) => r[13] !== '-').length === 1, raw);
  const real = rows.filter((r) => !r[2].startsWith('+') && r[12] === '-');
  check('real devices say how late the picture is', real.length === 14 && real.every((r) => +r[3] > 0 && r[5] !== '-' && Math.abs(+r[5]) < 1000), raw);
  check('half as often is noticed', real.filter((r) => r[1] === '30').every((r) => +r[7] < 0.5), raw);
  check('every number is one', !/NaN|Infinity|undefined/.test(await host.textContent('#end')), raw);
  check('the guests get the same result', (await Promise.all(guests.map((g) => g.textContent('#raw')))).every((x) => x === raw));
  check('nothing is wider than the phone', await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await host.screenshot({ path: 'test/out/lan-result.png', fullPage: true });
  if (process.argv[2] === 'show') console.log(raw);
} catch (e) { check('it goes through', false, String(e)); }
check('no errors', !wrong.length, wrong.join(' | '));
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
