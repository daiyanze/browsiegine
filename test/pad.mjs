// The example with a gamepad, played with one made of numbers: through the menu, into the game and out again.
// No real gamepad is needed. Build the docs first.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const server = createServer((q, a) => {
  try { const b = readFileSync(`docs/out${new URL(q.url, 'http://x').pathname}`); a.writeHead(200, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : 'text/html' }); a.end(b); } catch { a.writeHead(404); a.end(); }
}).listen(0);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const wrong = [];
page.on('pageerror', (e) => wrong.push(String(e)));
await page.addInitScript(() => {
  const real = { id: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  window.gamepad = real;
  navigator.getGamepads = () => [window.gamepad];
});
await page.goto(`http://localhost:${server.address().port}/demos/pad.en.html`);
const frames = (n) => page.evaluate((n) => new Promise((f) => { const go = () => (n-- ? requestAnimationFrame(go) : f()); go(); }), n);
const hold = async (i, on) => { await page.evaluate(([i, on]) => { window.gamepad.buttons[i] = { pressed: on, value: +on }; }, [i, on]); await frames(2); };
const press = async (i) => { await hold(i, true); await hold(i, false); };
const focus = () => page.evaluate(() => document.activeElement.textContent);
const open = () => page.evaluate(() => !document.querySelector('#panel').hidden);
const hints = () => page.evaluate(() => [...document.querySelectorAll('#help > *')].filter((e) => e.offsetWidth).map((e) => e.className + ' ' + e.textContent).join());

check('at first the hints are for the keyboard', (await hints()).startsWith('keys'));
await press(12);
check('the first press brings the hints of this gamepad', (await hints()).startsWith('pad Ⓛ move B jump + pause'), await hints());
const seen = [await focus()];
for (const i of [12, 14, 14, 15]) { await press(i); seen.push(await focus()); }
check('the cross walks from button to button and stops at the edge', seen.join() === 'Play,Green,Yellow,Yellow,Green', seen.join());
await page.evaluate(() => { window.gamepad.axes = [0, 1, 0, 0]; }); await frames(3); await page.evaluate(() => { window.gamepad.axes = [0, 0, 0, 0]; }); await frames(2);
check('so does the stick', (await focus()) === 'Play', await focus());
await hold(1, true);
check('the right button agrees on this gamepad', !(await open()));
await hold(1, false);
await press(9);
check('the menu button pauses', await open());
await press(0);
check('and the lower one goes back', !(await open()));
await press(9);
await page.keyboard.press('KeyX');
check('a key brings the other hints back', (await hints()).startsWith('keys'));
await press(0); await frames(2);
await page.evaluate(() => { window.gamepad = null; }); await frames(2);
check('a gamepad that is gone pauses the game', (await open()) && (await hints()).startsWith('keys'));
check('nothing went wrong', !wrong.length, wrong.join(' | '));
await browser.close();
server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
