// Pages that one leafs through, and swipes as actions: with real touches, keys and a wheel in Chrome, and a gamepad made of numbers.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Controls, Pager, Shell } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
Object.assign(w, { clicks: [], turns: [], went: [], hits: [], runs: 0, seen: [] });
// Whether the browser may still make a click of the last touch.
addEventListener('touchend', (e) => { w.free = !e.defaultPrevented; });
document.addEventListener('click', (e) => w.clicks.push((e.target as HTMLElement).textContent));
const shell = new Shell({ title: q('#title'), paused: q('#paused'), done: q('#done') }, {});
const pager = new Pager(q('#pages'), { controls: shell.controls, turn: (p, hand) => w.turns.push(p + (hand ? '' : ' by itself')) });
// A game of steps, with one way that means something else and one that is a command.
const c = new Controls<string>({ jump: { keys: ['Space'], swipe: 'up' }, pause: { keys: ['KeyP'], swipe: 'down', run: () => { w.runs++; } } }, { on: () => !q('#field').hidden, swipe: q('#field') });
const plain = new Pager(q('#plain'), { of: () => 4, draw: (at) => { w.drawn = at; } });
Object.assign(w, { shell, pager, c, plain });
let last = performance.now();
const run = (now: number) => { shell.read((now - last) / 1000); last = now; c.read(); for (const a of ['jump', 'left', 'right', 'up', 'down']) if (c.hit(a)) w.hits.push(a); c.flush(); if (w.seen.at(-1) !== pager.at) w.seen.push(pager.at); requestAnimationFrame(run); };
requestAnimationFrame(run);
w.take = () => { const r = { page: pager.page, at: pager.at, turns: w.turns.join(), clicks: w.clicks.join(), hits: w.hits.join(), runs: w.runs, focus: document.activeElement?.textContent }; w.turns = []; w.clicks = []; w.hits = []; w.runs = 0; return r; };
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;font:20px/1 sans-serif}#title{display:grid;gap:10px}[hidden]{display:none!important}#pages{height:300px}#pages>div{display:grid;grid-template:1fr 1fr/1fr 1fr}button{font:inherit}#plain,#field{height:120px;background:#ccc}</style>
<section id="title"><div id="pages">${[1, 2, 3].map((n) => `<div>${['a', 'b', 'c', 'd'].map((x) => `<button>${x}${n}</button>`).join('')}</div>`).join('')}</div><button id="start" data-first>Start</button></section>
<section id="paused" hidden></section><section id="done" hidden></section><div id="plain"></div><div id="field" hidden></div>`;

const browser = await chromium.launch(), wrong = [];
const open = async (how = {}) => {
  const page = await (await browser.newContext({ viewport: { width: 400, height: 700 }, ...how })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => { window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; });
  // How fast a finger is must not depend on how busy this machine is: its events are 16 ms apart, however late they come.
  await page.addInitScript(() => {
    const real = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp').get, at = new WeakMap();
    window.clock = 1000;
    Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() { if (this.type === 'click') return window.clock; if (!this.type.startsWith('touch')) return real.call(this); if (!at.has(this)) at.set(this, window.clock += 16); return at.get(this); } });
  });
  await page.goto('http://game.test/');
  await page.addScriptTag({ content: code });
  return page;
};
const frames = (p, n = 2) => p.evaluate(async (n) => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); }, n);
const take = async (p) => { await frames(p); return p.evaluate(() => window.take()); };
const rest = async (p) => { await frames(p); await p.waitForFunction(() => !window.pager.moving); return take(p); };

// ---- a finger ----
const phone = await open({ hasTouch: true, isMobile: true }), cdp = await phone.context().newCDPSession(phone);
const touch = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y, id = 0]) => ({ x, y, id })) });
const drag = async ([x, y], [u, v], n = 6) => { await touch('touchStart', [x, y]); for (let i = 1; i <= n; i++) { await touch('touchMove', [x + ((u - x) * i) / n, y + ((v - y) * i) / n]); await phone.waitForTimeout(8); } };
const swipe = async (from, to, hold = 0) => { await drag(from, to); if (hold) await later(hold); await touch('touchEnd'); };
const later = (ms) => phone.evaluate((ms) => { window.clock += ms; }, ms);
is('it begins on the first page', await take(phone), { page: 0, at: 0, turns: '' });
await drag([300, 60], [200, 60]); await frames(phone);
is('the page follows the finger', await phone.evaluate(() => ({ at: window.pager.at, page: window.pager.page, x: Math.round(document.querySelector('#pages').children[1].getBoundingClientRect().x) })), { at: 0.25, page: 0, x: 300 });
await later(120); await touch('touchEnd');
is('let go too early, it comes back, and nothing is pressed', await rest(phone), { page: 0, at: 0, turns: '', clicks: '' });
await phone.evaluate(() => { window.seen = []; }); await swipe([190, 60], [110, 60]);
is('a short throw goes on', await rest(phone), { page: 1, at: 1, turns: '1', clicks: '' });
const way = await phone.evaluate(() => window.seen); check('on the way there are pictures in between, never back and never too far', way.filter((v) => v > 0.2 && v < 1).length > 4 && way.every((v, i) => v <= 1 && (!i || v >= way[i - 1])), JSON.stringify(way));
// What once opened a game by mistake: the second swipe, which began and ended on the same button.
await swipe([190, 60], [20, 60]); is('another one right away, all on one button, presses nothing', { ...(await rest(phone)), free: await phone.evaluate(() => window.free) }, { page: 2, turns: '2', clicks: '', free: false });
await phone.touchscreen.tap(100, 60); is('the next tap is heard, once', await take(phone), { clicks: 'a3' });
await drag([350, 60], [50, 60]); is('at the end it only gives a little', { ok: await phone.evaluate(() => window.pager.at > 2.1 && window.pager.at < 2.4) }, { ok: true }); await touch('touchEnd');
is('and comes back', await rest(phone), { page: 2, at: 2, turns: '', clicks: '' });
await swipe([20, 60], [380, 60]); await phone.waitForTimeout(30); await swipe([20, 60], [200, 60]); is('two quick ones are two pages', await rest(phone), { page: 0, turns: '1,0', clicks: '' });
await drag([380, 60], [80, 60]); for (const x of [110, 150, 190]) await touch('touchMove', [x, 60]); await touch('touchEnd'); is('thrown back, it stays', await rest(phone), { page: 0, turns: '' });
await swipe([300, 60], [60, 60], 150); is('pulled over by more than half, it goes on without a throw', await rest(phone), { page: 1, turns: '1', clicks: '' });
// A phone that draws eight pictures a second: one move, or none, and the rest of the way only when the finger is up.
const late = (...xs) => phone.evaluate((xs) => { const e = document.elementFromPoint(xs[0], 60); xs.forEach((x, i) => { const end = i === xs.length - 1, t = new Touch({ identifier: 1, target: e, clientX: x, clientY: 60 }); if (i) window.clock += 100; e.dispatchEvent(new TouchEvent(!i ? 'touchstart' : end ? 'touchend' : 'touchmove', { bubbles: true, cancelable: true, touches: end ? [] : [t], changedTouches: [t] })); }); }, xs);
if (browser.browserType().name() !== 'webkit') {
  await late(300, 200, 60); is('a busy phone that tells of one move', await rest(phone), { page: 2, turns: '2', clicks: '' });
  await late(60, 300); is('or of none', await rest(phone), { page: 1, turns: '1', clicks: '' });
}
await swipe([100, 40], [108, 125]); is('up and down over a button is no press and turns nothing', await rest(phone), { page: 1, turns: '', clicks: '' });
await touch('touchStart', [100, 60]); await touch('touchMove', [106, 62]); await touch('touchEnd'); 
// In WebKit a script makes these touches, and no click ever comes of them. There it only counts that the browser may make one.
const shaken = await take(phone); is('a finger that shakes a little still taps', { ...shaken, free: await phone.evaluate(() => window.free) }, { page: 1, free: true, ...(browser.browserType().name() === 'webkit' ? {} : { clicks: 'a2' }) });
await drag([300, 60], [250, 60]); await touch('touchStart', [250, 60, 0], [100, 60, 1]); await touch('touchEnd'); is('a second finger ends it', await rest(phone), { page: 1, at: 1, turns: '', clicks: '' });
await swipe([300, 60], [150, 60]); await touch('touchStart', [100, 60]); await touch('touchEnd'); is('a tap while it flies only catches it', await rest(phone), { page: 2, clicks: '' });
check('pages that are not there cannot be reached', await phone.evaluate(() => [...document.querySelector('#pages').children].map((e) => e.inert && e.style.visibility === 'hidden').join()) === 'true,true,false');
await swipe([300, 420], [100, 420]); is('pages on a canvas', { at: await phone.waitForFunction(() => window.drawn === 1).then(() => 1) }, { at: 1 });

// ---- swipes in a game ----
await phone.evaluate(() => { document.querySelector('#title').hidden = true; document.querySelector('#plain').hidden = true; document.querySelector('#field').hidden = false; window.take(); });
await swipe([200, 60], [100, 65]); is('a swipe is a step to the left', await take(phone), { hits: 'left' });
await swipe([200, 100], [205, 20]); is('and another action where the game asks for it', await take(phone), { hits: 'jump' });
await swipe([200, 20], [205, 100]); is('or a command', await take(phone), { hits: '', runs: 1 });
await phone.touchscreen.tap(200, 60); is('a tap is none', await take(phone), { hits: '' });
is('the hint is an arrow', await phone.evaluate(() => ({ t: window.c.fill('{jump} {left}') })), { t: '↑ ' });
await phone.evaluate(() => { document.querySelector('#field').hidden = true; }); await swipe([200, 60], [100, 65]); is('hidden it hears nothing', await take(phone), { hits: '' });

// ---- keys, wheel and gamepad, without a word about them ----
const desk = await open({ viewport: { width: 800, height: 700 } });
await desk.keyboard.press('PageDown'); is('Page Down turns', await rest(desk), { page: 1, turns: '1' });
await desk.keyboard.press('PageUp'); is('and Page Up back', await rest(desk), { page: 0, turns: '0' });
await desk.focus('#pages button:nth-child(4)'); await desk.keyboard.press('ArrowRight'); is('an arrow at the edge goes on in the same row', await rest(desk), { page: 1, at: 1, focus: 'c2' });
await desk.keyboard.press('ArrowRight'); is('within a page it only goes there', await rest(desk), { page: 1, focus: 'd2' });
await desk.keyboard.press('ArrowLeft'); await desk.keyboard.press('ArrowLeft'); is('and back to the near side of the page before', await rest(desk), { page: 0, focus: 'd1' });
await desk.mouse.move(300, 100); await desk.mouse.wheel(0, 120); await desk.waitForFunction(() => window.pager.page); is('a wheel turns', await rest(desk), { page: 1, turns: '1' });
await desk.waitForTimeout(300); await desk.evaluate(() => { for (let i = 0; i < 12; i++) document.querySelector('#pages').dispatchEvent(new WheelEvent('wheel', { deltaX: -40 + i * 3, bubbles: true })); }); is('a touchpad that goes on by itself is one page', await rest(desk), { page: 0 });
await desk.click('#pages button'); is('a mouse clicks as ever', await take(desk), { clicks: 'a1' });
const button = async (i) => { for (const down of [true, false]) { await desk.evaluate(([i, down]) => { window.gamepad = { connected: true, index: 0, id: 'test', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, n) => ({ pressed: down && n === i, value: +(down && n === i) })) }; }, [i, down]); await frames(desk, 3); } };
await button(5); is('the shoulder turns', await rest(desk), { page: 1 }); await button(4); is('and back', await rest(desk), { page: 0 });
await desk.focus('#pages button:nth-child(2)'); await button(15); is('the cross goes on at the edge', await rest(desk), { page: 1, focus: 'a2' });
is('the hints know', await desk.evaluate(() => ({ k: window.shell.controls.cap('pageOn', 'pad') })), { k: 'RB' });
await desk.evaluate(() => { document.querySelector('#pages').lastElementChild.remove(); window.pager.go(5); }); is('a program turns too, as far as there are pages', await rest(desk), { page: 1 });
await desk.evaluate(() => { document.querySelector('#pages').lastElementChild.remove(); window.pager.show(); }); is('a page that is gone is left', await rest(desk), { page: 0, at: 0 });

const calm = await open({ viewport: { width: 800, height: 700 }, reducedMotion: 'reduce' });
await calm.evaluate(() => window.pager.turn(1)); is('who wants no motion gets none', await calm.evaluate(() => ({ at: window.pager.at })), { at: 1 });

check('no errors', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all good');
process.exit(failures ? 1 : 0);
