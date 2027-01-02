// All that fingers do besides swiping, the map that one pinches, the cards that one drags, pages up and down and lists that
// scroll: with real touches, a mouse and keys in Chrome, and a gamepad made of numbers.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));
const close = (a, b, by = 1) => Math.abs(a - b) <= by;

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Controls, Drag, Gestures, Menu, Pager, Zoom } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
Object.assign(w, { said: [], zooms: [], clicks: 0 });
const say = (s: string) => (x: number, y: number) => w.said.push(s + ' ' + Math.round(x) + ' ' + Math.round(y));
const show = location.hash.slice(1);
for (const e of document.querySelectorAll<HTMLElement>('body>*')) e.hidden = e.id !== show;
w.sum = { dx: 0, dy: 0, scale: 1, turn: 0 };
const c = (w.c = new Controls<string>({ eat: { keys: ['KeyE'], touch: 'tap' }, dash: { keys: ['KeyX'], touch: 'double' }, duck: { keys: ['KeyC'], touch: 'hold' } }, { on: () => show === 'field', swipe: q('#field'), names: { hold: 'hold' } }));
const make: Record<string, () => void> = {
  bare: () => { q('#bare button').onclick = () => w.clicks++; new Gestures(q('#bare'), { tap: say('tap'), double: say('double'), hold: say('hold'), move: (g) => { const s = w.sum; s.dx += g.dx; s.dy += g.dy; s.scale *= g.scale; s.turn += g.turn; s.fingers = g.fingers; }, end: (vx, vy) => w.said.push('end ' + (vx > 100 ? 'right' : vx < -100 ? 'left' : 'still')) }); },
  map: () => { w.zoom = new Zoom(q('#map'), { controls: c, tap: say('place'), turn: location.search === '?turn', move: () => w.push ?? null }); },
  cards: () => { w.drops = []; w.drag = new Drag(q('#cards'), { items: '.card', into: '.slot', can: (i, to) => !to.matches('#full'), drop: (i, to) => { to.append(i); w.drops.push(i.id + '>' + to.id); } }); w.menu = new Menu(c.pad, () => q('#cards')); },
  tall: () => { w.pager = new Pager(q('#tall'), { way: 'y', controls: c, turn: (p) => w.said.push(p) }); w.menu = new Menu(c.pad, () => q('#tall')); },
  list: () => {
    const row = () => { const b = document.createElement('button'); b.textContent = String(q('#list').children.length); b.onclick = () => w.clicks++; q('#list').append(b); };
    for (let i = 0; i < 20; i++) row();
    w.asked = 0; w.fresh = 0; w.pulls = [];
    w.pager = new Pager(q('#list'), { list: true, controls: c, turn: (p, hand) => w.said.push(p + (hand ? '' : ' by itself')), pull: (n) => w.pulls.push(n), fresh: async () => { w.fresh++; await new Promise((f) => { w.loaded = f; }); },
      more: async () => { w.asked++; await new Promise((f) => setTimeout(f, 50)); if (q('#list').children.length >= 60) return false; for (let i = 0; i < 20; i++) row(); } });
    w.menu = new Menu(c.pad, () => q('#list'));
  },
};
make[show]?.();
let last = performance.now();
const run = (now: number) => { c.read(); w.menu?.read((now - last) / 1000); last = now; for (const a of ['eat', 'dash', 'duck', 'left']) if (c.hit(a)) w.said.push(a); w.ducks = c.down('duck'); c.flush(); requestAnimationFrame(run); };
requestAnimationFrame(run);
addEventListener('keydown', (e) => { const way = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as any)[e.code]; if (way && w.menu) { e.preventDefault(); w.menu.move(way); } });
w.take = () => { const s = w.said.join(); w.said = []; const n = w.clicks; w.clicks = 0; return { s, n }; };
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;font:20px/1 sans-serif}[hidden]{display:none!important}body>*{width:400px;height:400px;background:#ccc}
#map>i{display:block;width:400px;height:400px;background:linear-gradient(45deg,red,blue)}#cards{display:flex;flex-wrap:wrap;align-content:start;gap:20px}.slot{width:160px;height:100px;background:#888;border:0;padding:0}.card{width:60px;height:60px}
#tall>div{display:grid;grid-template:1fr 1fr/1fr 1fr}#list{display:grid;grid-auto-rows:50px;gap:10px}button{font:inherit}</style>
<div id="bare"><button style="margin:20px;width:100px;height:60px">b</button></div><div id="field"></div><div id="map"><i></i></div>
<div id="cards"><div class="slot" id="from"><button class="card" id="one">1</button><button class="card" id="two">2</button></div><div class="slot" id="to"><button id="here">here</button></div><div class="slot" id="full"></div></div>
<div id="tall">${[1, 2, 3].map((n) => `<div>${['a', 'b', 'c', 'd'].map((x) => `<button>${x}${n}</button>`).join('')}</div>`).join('')}</div><div id="list"></div>`;

const browser = await chromium.launch(), wrong = [], webkit = browser.browserType().name() === 'webkit';
const open = async (what, how = {}, query = '') => {
  const page = await (await browser.newContext({ viewport: { width: 400, height: 700 }, ...how })).newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => { window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; });
  await page.goto(`http://game.test/${query}#${what}`);
  await page.addScriptTag({ content: code });
  const cdp = how.hasTouch && await page.context().newCDPSession(page);
  const t = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  /** One finger or more, from here to there. */
  const go = async (from, to, n = 6) => { await t('touchStart', ...from); for (let i = 1; i <= n; i++) { await t('touchMove', ...from.map(([x, y], k) => [x + ((to[k][0] - x) * i) / n, y + ((to[k][1] - y) * i) / n])); await page.waitForTimeout(16); } };
  const frames = (n = 2) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); }, n);
  const take = async () => { await frames(); return page.evaluate(() => window.take()); };
  const press = async (i, axes = [0, 0, 0, 0], ms = 0) => { for (const down of [true, false]) { await page.evaluate(([i, down, axes]) => { window.gamepad = { connected: true, index: 0, id: 'test', mapping: 'standard', axes: down ? axes : [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, n) => ({ pressed: down && n === i, value: +(down && n === i) })) }; }, [i, down, axes]); await frames(3); if (down && ms) await page.waitForTimeout(ms); } };
  return { page, t, go, frames, take, press, 
    // What stands in for a tap in WebKit ends in a real click of a mouse, which here is one more tap. No phone does that.
    tap: async (x, y) => { if (!webkit) return page.touchscreen.tap(x, y); await t('touchStart', [x, y]); await t('touchEnd'); }, get: (f, a) => page.evaluate(f, a), until: (f, a) => page.waitForFunction(f, a) };
};
const PHONE = { hasTouch: true, isMobile: true };
const later = (p, ms) => p.page.waitForTimeout(ms);

const fingers = async () => {
  const p = await open('bare', PHONE);
  await p.tap(200, 300); is('a tap waits for a second one', await p.take(), { s: '' }); await p.until(() => window.said.length); is('and is one when none comes', await p.take(), { s: 'tap 200 300' });
  await p.tap(200, 300); await p.tap(206, 304); await later(p, 400); is('two quick taps are one double tap', await p.take(), { s: 'double 206 304' });
  await p.tap(50, 300); await p.tap(350, 300); await later(p, 400); is('far from each other they are two', await p.take(), { s: 'tap 50 300,tap 350 300' });
  await p.t('touchStart', [100, 200]); await p.until(() => window.said.length); await p.t('touchEnd'); await later(p, 400); is('a finger that lies still is held, and no tap', await p.take(), { s: 'hold 100 200' });
  await p.go([[100, 200]], [[220, 230]]); await later(p, 120); await p.t('touchEnd'); is('a dragged one moves and ends', { ...(await p.take()), ...(await p.get(() => window.sum)) }, { s: 'end still', dx: 120, dy: 30, scale: 1, fingers: 1 });
  await p.go([[60, 50]], [[110, 60]], 3); await p.t('touchEnd'); await later(p, 100); is('dragged off a button, nothing is pressed', await p.take(), { n: 0 });
  if (!webkit) { await p.tap(60, 50); await later(p, 400); is('tapped, it is', await p.take(), { n: 1 }); }
  await p.get(() => { window.take(); window.sum = { dx: 0, dy: 0, scale: 1, turn: 0 }; });
  await p.go([[150, 200], [250, 200]], [[100, 200], [300, 200]]); await p.t('touchEnd'); await later(p, 400); const two = { ...(await p.take()), ...(await p.get(() => window.sum)) }; check('two fingers that spread double it, and are no tap', two.s === 'end still' && close(two.scale, 2, 0.01) && close(two.dx, 0), JSON.stringify(two));
  await p.get(() => { window.sum = { dx: 0, dy: 0, scale: 1, turn: 0 }; }); await p.t('touchStart', [150, 200], [250, 200]); for (let a = 1; a <= 9; a++) await p.t('touchMove', ...[Math.PI, 0].map((o) => [200 + 50 * Math.cos(o + (a * Math.PI) / 18), 200 + 50 * Math.sin(o + (a * Math.PI) / 18)])); await p.t('touchEnd');
  check('and turn it by a quarter', await p.get(() => Math.abs(window.sum.turn - Math.PI / 2) < 0.05 && Math.abs(window.sum.scale - 1) < 0.05));

  const f = await open('field', PHONE);
  await f.tap(200, 200); await f.until(() => window.said.length); is('in a game a tap is an action', await f.take(), { s: 'eat' });
  await f.tap(200, 200); await f.tap(200, 200); await later(f, 400); is('two are another', await f.take(), { s: 'dash' });
  await f.t('touchStart', [200, 200]); await f.until(() => window.ducks); await f.frames(4); const down = await f.get(() => window.ducks); await f.t('touchEnd'); await f.frames(3); is('a held one is down until it is let go', { ...(await f.take()), down, up: await f.get(() => !window.ducks) }, { s: 'duck', down: true, up: true });
  await f.go([[300, 200]], [[200, 200]]); await f.t('touchEnd'); await later(f, 400); is('a swipe is still a swipe', await f.take(), { s: 'left' });
  is('the hint has the words of the game', await f.get(() => ({ h: window.c.cap('duck', 'touch'), k: window.c.cap('duck', 'keys') })), { h: 'hold', k: 'C' });
  await f.page.keyboard.press('KeyC'); is('and a key does the same', await f.take(), { s: 'duck' });
};

const mouse = async () => {
  const p = await open('bare'), m = p.page.mouse;
  await m.click(200, 300); await p.until(() => window.said.length); is('a mouse clicks', await p.take(), { s: 'tap 200 300' });
  await m.dblclick(200, 300); await later(p, 400); is('twice', await p.take(), { s: 'double 200 300' });
  await m.click(200, 300, { button: 'right' }); await later(p, 400); is('the right button holds', await p.take(), { s: 'hold 200 300' });
  await m.move(60, 50); await m.down(); await m.move(120, 80, { steps: 4 }); await m.move(60, 50, { steps: 4 }); await m.up(); await later(p, 50); is('it drags, and that is no click', { ...(await p.take()), ...(await p.get(() => window.sum)) }, { n: 0, dx: 0, dy: 0 });
  await m.wheel(0, -100); await p.until(() => window.sum.scale > 1.1); check('the wheel zooms', true);
};

const map = async () => {
  const z = (p) => p.get(() => { const { x, y, scale, angle } = window.zoom; return { x, y, scale, angle }; }), still = (p) => p.until(() => !window.zoom.moving);
  const p = await open('map', PHONE);
  await p.go([[150, 100], [250, 100]], [[100, 100], [300, 100]]); await p.t('touchEnd'); await still(p); let s = await z(p); check('a map under two fingers grows, and what lay between them stays there', close(s.scale, 2, 0.02) && close(s.x, -200, 3) && close(s.y, -100, 3), JSON.stringify(s));
  await p.go([[200, 200]], [[260, 240]]); await later(p, 120); await p.t('touchEnd'); await still(p); s = await z(p); check('one finger moves it', close(s.x, -140, 3) && close(s.y, -60, 3), JSON.stringify(s));
  await p.tap(260, 240); await p.until(() => window.said.length); is('a tap knows the place on the map', { at: (await p.take()).s.split(' ').slice(1).every((v, i) => close(+v, [200, 150][i], 3)) }, { at: true });
  await p.go([[100, 100]], [[390, 390]]); await p.t('touchEnd'); await still(p); s = await z(p); check('it never leaves its frame', s.x === 0 && s.y === 0, JSON.stringify(s));
  // A busy machine brings the events late, and a finger that rests before it leaves throws nothing. Then once more, from the same place.
  await p.get(() => { window.came = []; for (const e of ['touchstart', 'touchmove', 'touchend']) document.addEventListener(e, () => window.came.push(performance.now()), true); });
  let early = 0, late = true;
  for (let i = 0; i < 8 && late; i++) {
    await p.get(() => { window.came = []; window.zoom.pan(-window.zoom.x, -window.zoom.y); });
    await p.go([[300, 300]], [[240, 300]], 4); await p.t('touchEnd'); early = (await z(p)).x; await still(p); s = await z(p);
    late = await p.get(() => { const c = window.came; return c.at(-1) - c[0] > 250 || c.at(-1) - c.at(-2) > 60; });
  }
  check('thrown, it goes on for a while', s.x < early - 10 || s.x < -75, `${early} ${s.x}${late ? ' the machine was too slow for a throw' : ''}`);
  await p.tap(200, 200); await p.tap(200, 200); await p.frames(3); await still(p); is('two taps lead back to all of it', await z(p), { scale: 1, x: 0, y: 0 });
  await p.tap(100, 100); await p.tap(100, 100); await p.frames(3); await still(p); s = await z(p); check('and two more to what is under them', s.scale === 2.5 && close(s.x, -150) && close(s.y, -150), JSON.stringify(s));

  const t = await open('map', PHONE, '?turn'); await t.t('touchStart', [150, 200], [250, 200]); for (let a = 1; a <= 9; a++) await t.t('touchMove', ...[Math.PI, 0].map((o) => [200 + 50 * Math.cos(o + (a * Math.PI) / 18), 200 + 50 * Math.sin(o + (a * Math.PI) / 18)])); await t.t('touchEnd'); await still(t);
  const mid = await t.get(() => ({ a: window.zoom.angle, ...window.zoom.place(200, 200) })); check('one that turns turns about the fingers', close(mid.a, Math.PI / 2, 0.05) && close(mid.x, 200, 4) && close(mid.y, 200, 4), JSON.stringify(mid));
  await t.get(() => window.zoom.zoom(2)); await t.frames(3); await still(t); await t.tap(200, 200); await t.tap(200, 200); await t.frames(3); await still(t); is('and two taps put it upright', await z(t), { scale: 1, angle: 0 });

  const d = await open('map'); await d.page.mouse.move(200, 200); await d.page.mouse.wheel(0, -300); await d.until(() => window.zoom.scale > 1.2); check('a wheel zooms the map', close((await d.get(() => window.zoom.place(200, 200))).x, 200)); await d.get(() => window.zoom.zoom(1)); await still(d);
  await d.page.keyboard.press('Equal'); await d.frames(3); await still(d); is('plus', await z(d), { scale: 1.5 }); await d.page.keyboard.press('Minus'); await d.frames(3); await still(d); is('and minus', await z(d), { scale: 1 });
  await d.press(7); await still(d); is('a shoulder button', await z(d), { scale: 1.5 }); await d.press(-1, [0, 0, 1, 0], 100); s = await z(d); check('the right stick moves it', s.x < -105, JSON.stringify(s));
  await d.get(() => { window.push = { x: -1, y: 0 }; }); await d.until(() => window.zoom.x === 0); check('and so does what the game gives', true);
};

const cards = async () => {
  const where = (p, id) => p.get((id) => document.getElementById(id).parentElement.id, id), p = await open('cards', PHONE);
  await p.go([[30, 30]], [[260, 50]]); await p.frames(); is('a card follows the finger, and the place shows it', await p.get(() => ({ x: Math.round(document.querySelector('#one').getBoundingClientRect().x), over: document.querySelector('[data-over]')?.id, held: document.querySelector('[data-held]')?.id })), { x: 230, over: 'to', held: 'one' });
  await p.t('touchEnd'); is('let go, it is there', { at: await where(p, 'one'), marks: await p.get(() => document.querySelectorAll('[data-held],[data-over]').length) }, { at: 'to', marks: 0 });
  await p.go([[30, 30]], [[30, 170]]); await p.t('touchEnd'); is('where it may not go it goes back', { at: await where(p, 'two'), t: await p.get(() => document.querySelector('#two').style.translate) }, { at: 'from', t: '' });
  const d = await open('cards'), m = d.page.mouse; await m.move(30, 30); await m.down(); await m.move(260, 50, { steps: 5 }); await m.up(); await d.frames(); is('a mouse drags too', { at: await where(d, 'one'), held: await d.get(() => !!window.drag.item) }, { at: 'to', held: false });
  await later(d, 250); await d.page.click('#two'); is('a click picks it', { held: await d.get(() => window.drag.item?.id) }, { held: 'two' }); await d.page.keyboard.press('Escape'); is('and Escape lets go', { held: await d.get(() => !!window.drag.item) }, { held: false });
  await d.page.focus('#two'); await d.page.keyboard.press('Enter'); await d.page.keyboard.press('ArrowRight'); await d.page.keyboard.press('Enter'); is('with keys alone', { at: await where(d, 'two') }, { at: 'to' });
  const g = await open('cards'); await g.page.focus('#two'); await g.press(-1, [1, 0, 0, 0]); await g.page.focus('#two'); await g.press(0); await g.press(15); await g.press(0); is('with a gamepad alone', { at: await where(g, 'two'), d: await g.get(() => window.drops.join()) }, { at: 'to', d: 'two>to' });
};

const pages = async () => {
  const rest = async (p) => { await p.frames(); await p.until(() => !window.pager.moving); return p.get(() => ({ page: window.pager.page, at: window.pager.at, focus: document.activeElement.textContent })); };
  const p = await open('tall', PHONE); await p.go([[100, 300]], [[100, 200]]); is('pages that turn up and down follow the finger', { y: await p.get(() => Math.round(document.querySelector('#tall').children[1].getBoundingClientRect().y)) }, { y: 300 });
  await later(p, 120); await p.t('touchEnd'); is('let go too early, they come back', await rest(p), { page: 0, at: 0 }); await p.go([[100, 350]], [[100, 50]]); await later(p, 120); await p.t('touchEnd'); is('and go on', await rest(p), { page: 1, at: 1 });
  await p.go([[300, 100]], [[50, 110]]); await p.t('touchEnd'); is('to the side is not theirs', await rest(p), { page: 1 });
  const d = await open('tall'); await d.page.focus('#tall button:nth-child(4)'); await d.page.keyboard.press('ArrowDown'); is('an arrow at the lower edge goes on in the same column', await rest(d), { page: 1, focus: 'b2' });
  await d.page.keyboard.press('ArrowUp'); is('and back', await rest(d), { page: 0, focus: 'd1' }); await d.page.keyboard.press('PageDown'); is('Page Down', await rest(d), { page: 1 }); await d.press(4); is('the shoulder', await rest(d), { page: 0 });
  await d.page.mouse.move(100, 100); await d.page.mouse.wheel(0, 120); await d.until(() => window.pager.page === 1); check('and the wheel turn them too', true);

  // ---- lists ----
  const l = await open('list'), list = () => l.get(() => ({ top: Math.round(document.querySelector('#list').scrollTop), n: document.querySelector('#list').children.length, page: window.pager.page, asked: window.asked }));
  await l.page.keyboard.press('PageDown'); is('a list goes on by a screen, but for what was cut off', { ...(await rest(l)), ...(await list()) }, { page: 1, top: 340 }); is('and says so', await l.take(), { s: '1' });
  await l.press(5); is('the shoulder too', { ...(await rest(l)), ...(await list()) }, { page: 2, top: 680 }); await l.until(() => document.querySelector('#list').children.length === 40); await l.press(13); is('what then gets the focus is on that screen', { ok: await l.get(() => { const r = document.activeElement.getBoundingClientRect(); return document.activeElement.closest('#list') && r.top >= 0 && r.bottom <= 400; }) }, { ok: true }); is('more comes before the end is there', await list(), { n: 40, asked: 1, top: 680 });
  await l.page.mouse.move(100, 100); await l.page.mouse.wheel(0, 500); await l.until(() => document.querySelector('#list').scrollTop === 1180); await l.frames(); is('the wheel scrolls it as ever', await list(), { page: 3 });
  await l.get(() => window.pager.go(99)); await rest(l); await l.until(() => window.asked >= 2 && document.querySelector('#list').children.length === 60); await l.get(() => window.pager.go(99)); await rest(l); await l.until(() => window.asked === 3); await later(l, 120); await l.get(() => { window.pager.go(0); }); await rest(l); await l.get(() => window.pager.go(99)); await rest(l); is('when that was all it asks no more', { ...(await list()), end: await l.get(() => window.pager.page === window.pager.pages - 1) }, { asked: 3, n: 60, end: true });
  await l.get(() => { window.pager.go(0, true); document.querySelector('#list').children[5].focus(); }); for (let i = 0; i < 4; i++) await l.page.keyboard.press('ArrowDown'); await rest(l); is('the arrows bring along what they lead to', await l.get(() => { const r = document.activeElement.getBoundingClientRect(); return { t: document.activeElement.textContent, seen: r.top >= 0 && r.bottom <= 400 }; }), { t: '9', seen: true });
  await l.page.evaluate(() => { document.activeElement.blur(); window.pager.go(0, true); }); await l.page.keyboard.press('KeyR'); await l.frames(); is('a key loads it anew', await l.get(() => ({ f: window.fresh, y: document.querySelector('#list').style.translate, pull: window.pulls.at(-1) })), { f: 1, y: '0px 60px', pull: 1 }); await l.get(() => window.loaded()); await l.frames(); is('and it goes back when that is done', await l.get(() => ({ y: document.querySelector('#list').style.translate, pull: window.pulls.at(-1) })), { y: '', pull: 0 });
  const f = await open('list', PHONE);
  await f.go([[100, 100]], [[100, 140]]); await f.t('touchEnd'); is('pulled a little, a list only goes back', await f.get(() => ({ f: window.fresh, y: document.querySelector('#list').style.translate })), { f: 0, y: '' });
  await f.go([[100, 100]], [[100, 300]]); await f.t('touchEnd'); await f.frames(); is('pulled far, it loads, and presses nothing', { ...(await f.get(() => ({ f: window.fresh }))), ...(await f.take()) }, { f: 1, n: 0 }); await f.get(() => window.loaded()); await later(f, 300);
  // A browser that stops when the finger leaves: these touches come from a script, and so does the scrolling under them.
  const thrown = (rest) => f.get(async (rest) => { const b = document.querySelector('#list'), el = b.children[2], t = (type, y, end) => { const o = { identifier: 1, target: el, clientX: 100, clientY: y }; el.dispatchEvent(Object.assign(new UIEvent(type, { bubbles: true, cancelable: false }), { touches: end ? [] : [o], targetTouches: end ? [] : [o], changedTouches: [o] })); }, frame = () => new Promise(requestAnimationFrame);
    b.scrollTop = 0; await frame(); t('touchstart', 300); for (let i = 1; i <= 8; i++) { await frame(); b.scrollTop = i * 20; t('touchmove', 300 - i * 20); } for (let i = 0; i < rest; i++) await frame(); t('touchend', 140, true); const from = b.scrollTop, seen = []; for (let i = 0; i < 20; i++) { await frame(); seen.push(b.scrollTop); } return { from, seen }; }, rest);
  const one = await thrown(0); check('a thrown list goes on where the browser does not see to it', one.seen.at(-1) > one.from + 60 && one.seen.every((v, i) => !i || v >= one.seen[i - 1]), JSON.stringify(one));
  await f.until(() => !window.pager.moving);
  const end = await f.get(async () => { const b = document.querySelector('#list'), el = b.children[2], frame = () => new Promise(requestAnimationFrame), t = (type, end) => { const o = { identifier: 3, target: el, clientX: 100, clientY: 100 }; el.dispatchEvent(Object.assign(new UIEvent(type, { bubbles: true }), { touches: end ? [] : [o], targetTouches: end ? [] : [o], changedTouches: [o] })); };
    b.scrollTop = 260; await frame(); t('touchstart'); for (let i = 1; i <= 8; i++) { await frame(); b.scrollTop = 260 - i * 30; } t('touchend', true); const far = []; for (let i = 0; i < 90; i++) { await frame(); far.push(parseFloat(b.style.translate.split(' ')[1] ?? 0)); } return { most: Math.max(...far), least: Math.min(...far), left: b.style.translate, top: b.scrollTop, moving: window.pager.moving }; });
  check('at the end it bounces, once, and comes to rest', end.most > 8 && end.most < 150 && end.least > -1 && end.left === '' && end.top === 0 && !end.moving, JSON.stringify(end)); await thrown(0);
  await f.get(() => { const b = document.querySelector('#list'), o = { identifier: 2, target: b, clientX: 100, clientY: 100 }; b.dispatchEvent(Object.assign(new UIEvent('touchstart'), { touches: [o], targetTouches: [o], changedTouches: [o] })); }); const held = await f.get(() => document.querySelector('#list').scrollTop); await later(f, 200); check('a finger stops it', held === await f.get(() => document.querySelector('#list').scrollTop)); await f.get(() => { const b = document.querySelector('#list'); b.dispatchEvent(Object.assign(new UIEvent('touchend'), { touches: [], targetTouches: [], changedTouches: [] })); });
  const calm = await thrown(20); check('and one that was held still before stays', calm.seen.at(-1) === calm.from, JSON.stringify(calm));
  // A script's touches scroll nothing in WebKit.
  if (!webkit) { await f.go([[100, 350]], [[100, 100]]); await f.t('touchEnd'); await later(f, 300); is('a finger scrolls it freely', { ...(await f.get(() => ({ far: document.querySelector('#list').scrollTop > 200 }))), n: (await f.take()).n }, { far: true, n: 0 }); }
};

await Promise.all([fingers(), mouse(), map(), cards(), pages()].map((p) => p.catch((e) => check('it runs through', false, String(e).slice(0, 400) + (e.stack ?? '').split('\n').find((l) => l.includes('gestures.mjs'))))));
check('no errors', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all good');
process.exit(failures ? 1 : 0);
